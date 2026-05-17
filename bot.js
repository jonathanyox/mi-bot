const TelegramBot = require("node-telegram-bot-api");

const TOKEN = process.env.BOT_TOKEN;
const bot = new TelegramBot(TOKEN, { polling: true });

// ── Estado de usuarios ──────────────────────────────────────────────────────
const users = {};

function getUser(id) {
  if (!users[id]) {
    users[id] = {
      xp: 0,
      level: 1,
      completed: {},      // { questId: timestamp }
      streakDays: {},     // { "YYYY-MM-DD": true }
      claimedRewards: {}, // { rewardId: true }
    };
  }
  return users[id];
}

// ── Datos del juego ─────────────────────────────────────────────────────────
const LEVELS = [
  { min: 0,    title: "Aprendiz del equilibrio" },
  { min: 200,  title: "Explorador en proceso" },
  { min: 450,  title: "Guardián de hábitos" },
  { min: 800,  title: "Maestro del bienestar" },
  { min: 1200, title: "Psicólogo invencible 🏆" },
];

const QUESTS = [
  // MENTE
  {
    id: "q_salida_diaria",
    tree: "🧠 Mente",
    name: "La zona segura",
    type: "diaria",
    xp: 25,
    desc: "Sal a un lugar conocido hoy, aunque sea 10 minutos.",
    tasks: [
      "Identifica el lugar antes de salir",
      "Sal y regresa sin prisa",
      "Anota cómo te sentiste (1 línea)",
    ],
  },
  {
    id: "q_nuevo_territorio",
    tree: "🧠 Mente",
    name: "Nuevo territorio",
    type: "semanal",
    xp: 60,
    desc: "Ve a un lugar un poco menos conocido o más lejos.",
    tasks: [
      "Planifica el lugar con anticipación",
      "Ve con una estrategia de salida clara",
      "Registra el antes y después",
    ],
  },
  // CONSULTA
  {
    id: "q_nicho",
    tree: "💼 Consulta",
    name: "Define tu nicho",
    type: "única",
    xp: 80,
    desc: "Escribe en 2 oraciones quién eres, a quién ayudas y cómo.",
    tasks: [
      "Escribe tu propuesta en papel o doc",
      "Léela en voz alta — ¿suena auténtica?",
      "Ajústala hasta que sí",
    ],
  },
  {
    id: "q_publicacion",
    tree: "💼 Consulta",
    name: "Presencia viva",
    type: "semanal",
    xp: 50,
    desc: "Publica algo útil sobre ansiedad o bienestar en redes.",
    tasks: [
      "Elige un tema de tu expertise",
      "Escribe y publica (texto, carrusel o story)",
      "Responde cualquier comentario",
    ],
  },
  {
    id: "q_gremio",
    tree: "💼 Consulta",
    name: "Conexión gremial",
    type: "semanal",
    xp: 40,
    desc: "Participa en un grupo online de psicólogos.",
    tasks: [
      "Únete a al menos 1 grupo (FB, Telegram, Discord)",
      "Escribe una participación real",
    ],
  },
  // CUERPO
  {
    id: "q_registro_comida",
    tree: "💪 Cuerpo",
    name: "El registro honesto",
    type: "diaria",
    xp: 20,
    desc: "Anota todo lo que comes hoy. Sin cambiar nada todavía.",
    tasks: [
      "Registra cada comida y snack",
      "Anota el contexto (¿solo? ¿ansioso? ¿aburrido?)",
    ],
  },
  {
    id: "q_entrenamiento",
    tree: "💪 Cuerpo",
    name: "Sesión de fuerza",
    type: "diaria",
    xp: 30,
    desc: "Registra tu sesión de pesas de hoy.",
    tasks: [
      "Entrena tu sesión habitual de pesas",
      "Anota 1 logro del día (peso, reps, energía)",
    ],
  },
];

const REWARDS = [
  { id: "r1", icon: "🎬", name: "Serie o película sin culpa",  cost: 100 },
  { id: "r2", icon: "☕", name: "Café especial o postre",       cost: 150 },
  { id: "r3", icon: "🎮", name: "Tarde de videojuegos libre",  cost: 200 },
  { id: "r4", icon: "📚", name: "Libro nuevo",                 cost: 300 },
  { id: "r5", icon: "🛁", name: "Día de descanso total",       cost: 400 },
  { id: "r6", icon: "🏆", name: "Cena especial",               cost: 600 },
];

// ── Helpers ──────────────────────────────────────────────────────────────────
function getLevelData(xp) {
  let lv = LEVELS[0];
  for (const l of LEVELS) {
    if (xp >= l.min) lv = l;
  }
  const idx = LEVELS.indexOf(lv);
  const next = LEVELS[idx + 1];
  return { title: lv.title, idx: idx + 1, next };
}

function today() {
  return new Date().toISOString().split("T")[0];
}

function isCompletedToday(user, questId) {
  const ts = user.completed[questId];
  if (!ts) return false;
  return new Date(ts).toISOString().split("T")[0] === today();
}

function isCompletedThisWeek(user, questId) {
  const ts = user.completed[questId];
  if (!ts) return false;
  const d = new Date(ts);
  const now = new Date();
  const startOfWeek = new Date(now);
  startOfWeek.setDate(now.getDate() - now.getDay());
  startOfWeek.setHours(0, 0, 0, 0);
  return d >= startOfWeek;
}

function isQuestDone(user, quest) {
  if (quest.type === "diaria") return isCompletedToday(user, quest.id);
  if (quest.type === "semanal") return isCompletedThisWeek(user, quest.id);
  if (quest.type === "única") return !!user.completed[quest.id];
  return false;
}

function xpBar(xp) {
  const idx = LEVELS.findIndex((l) => xp < l.min);
  const current = idx === -1 ? LEVELS[LEVELS.length - 1] : LEVELS[idx - 1] || LEVELS[0];
  const next = idx === -1 ? null : LEVELS[idx];
  if (!next) return "▓▓▓▓▓▓▓▓▓▓ MAX";
  const pct = Math.round(((xp - current.min) / (next.min - current.min)) * 10);
  return "▓".repeat(pct) + "░".repeat(10 - pct) + ` ${xp - current.min}/${next.min - current.min}`;
}

// ── Menú principal ───────────────────────────────────────────────────────────
function mainMenu() {
  return {
    reply_markup: {
      keyboard: [
        ["⚔️ Misiones", "📊 Mi progreso"],
        ["🎁 Recompensas", "❓ Ayuda"],
      ],
      resize_keyboard: true,
    },
  };
}

// ── /start ───────────────────────────────────────────────────────────────────
bot.onText(/\/start/, (msg) => {
  const id = msg.chat.id;
  getUser(id);
  bot.sendMessage(
    id,
    `👋 *¡Bienvenido, Psicólogo Valiente!*\n\n` +
    `Este bot es tu sistema de misiones personales. Cada hábito que completes te da XP, subes de nivel y puedes canjear recompensas reales.\n\n` +
    `*Tus tres árboles de misiones:*\n` +
    `🧠 Mente — agorafobia y bienestar\n` +
    `💼 Consulta — emprender online\n` +
    `💪 Cuerpo — alimentación y ejercicio\n\n` +
    `Usa el menú para comenzar 👇`,
    { parse_mode: "Markdown", ...mainMenu() }
  );
});

// ── Misiones ─────────────────────────────────────────────────────────────────
bot.onText(/⚔️ Misiones/, (msg) => {
  const id = msg.chat.id;
  const user = getUser(id);

  const trees = ["🧠 Mente", "💼 Consulta", "💪 Cuerpo"];
  for (const tree of trees) {
    const treeQuests = QUESTS.filter((q) => q.tree === tree);
    let text = `*${tree}*\n`;
    const buttons = [];

    for (const q of treeQuests) {
      const done = isQuestDone(user, q);
      const status = done ? "✅" : "🔵";
      text += `\n${status} *${q.name}* _(${q.type}, +${q.xp} XP)_\n${q.desc}\n`;
      if (!done) {
        buttons.push([{ text: `⚔️ Completar: ${q.name}`, callback_data: `complete:${q.id}` }]);
      }
    }

    bot.sendMessage(id, text, {
      parse_mode: "Markdown",
      reply_markup: buttons.length ? { inline_keyboard: buttons } : undefined,
    });
  }
});

// ── Completar misión (callback) ──────────────────────────────────────────────
bot.on("callback_query", async (cb) => {
  const id = cb.message.chat.id;
  const data = cb.data;

  // Completar misión
  if (data.startsWith("complete:")) {
    const questId = data.replace("complete:", "");
    const quest = QUESTS.find((q) => q.id === questId);
    const user = getUser(id);

    if (!quest) return bot.answerCallbackQuery(cb.id, { text: "Misión no encontrada." });
    if (isQuestDone(user, quest)) {
      return bot.answerCallbackQuery(cb.id, { text: "Ya completaste esta misión 💪" });
    }

    // Mostrar checklist de tareas
    const taskButtons = quest.tasks.map((t, i) => [
      { text: `☐ ${t}`, callback_data: `task:${questId}:${i}` },
    ]);
    taskButtons.push([{ text: `✅ Confirmar y ganar +${quest.xp} XP`, callback_data: `confirm:${questId}` }]);

    await bot.sendMessage(
      id,
      `*${quest.name}*\n\n${quest.desc}\n\n_Tareas sugeridas:_`,
      { parse_mode: "Markdown", reply_markup: { inline_keyboard: taskButtons } }
    );
    bot.answerCallbackQuery(cb.id);
  }

  // Confirmar misión
  if (data.startsWith("confirm:")) {
    const questId = data.replace("confirm:", "");
    const quest = QUESTS.find((q) => q.id === questId);
    const user = getUser(id);

    if (!quest || isQuestDone(user, quest)) {
      return bot.answerCallbackQuery(cb.id, { text: "Ya estaba completada." });
    }

    user.completed[questId] = Date.now();
    const prevXp = user.xp;
    user.xp += quest.xp;
    user.streakDays[today()] = true;

    const prevLv = getLevelData(prevXp).idx;
    const newLvData = getLevelData(user.xp);

    let reply = `🎉 *¡Misión completada!*\n\n*${quest.name}*\n+${quest.xp} XP → Total: ${user.xp} XP\n${xpBar(user.xp)}`;

    if (newLvData.idx > prevLv) {
      reply += `\n\n🆙 *¡SUBISTE DE NIVEL!*\nAhora eres: _${newLvData.title}_`;
    }

    await bot.sendMessage(id, reply, { parse_mode: "Markdown", ...mainMenu() });
    bot.answerCallbackQuery(cb.id, { text: `+${quest.xp} XP ganados!` });
  }

  // Canjear recompensa
  if (data.startsWith("claim:")) {
    const rewardId = data.replace("claim:", "");
    const reward = REWARDS.find((r) => r.id === rewardId);
    const user = getUser(id);

    if (!reward) return bot.answerCallbackQuery(cb.id, { text: "Recompensa no encontrada." });
    if (user.claimedRewards[rewardId]) {
      return bot.answerCallbackQuery(cb.id, { text: "Ya canjeaste esto." });
    }
    if (user.xp < reward.cost) {
      return bot.answerCallbackQuery(cb.id, { text: `Te faltan ${reward.cost - user.xp} XP.` });
    }

    user.xp -= reward.cost;
    user.claimedRewards[rewardId] = true;

    await bot.sendMessage(
      id,
      `${reward.icon} *¡Recompensa canjeada!*\n\n_${reward.name}_\n\nTe la mereces. Disfrútala sin culpa. 🏆\n\nXP restante: ${user.xp}`,
      { parse_mode: "Markdown", ...mainMenu() }
    );
    bot.answerCallbackQuery(cb.id, { text: "¡Canjeado!" });
  }
});

// ── Progreso ─────────────────────────────────────────────────────────────────
bot.onText(/📊 Mi progreso/, (msg) => {
  const id = msg.chat.id;
  const user = getUser(id);
  const lvData = getLevelData(user.xp);

  const completedTotal = Object.keys(user.completed).length;
  const streakCount = Object.keys(user.streakDays).length;

  // Árbol por árbol
  const treeSummary = ["🧠 Mente", "💼 Consulta", "💪 Cuerpo"].map((tree) => {
    const qs = QUESTS.filter((q) => q.tree === tree);
    const done = qs.filter((q) => user.completed[q.id]).length;
    const bar = "▓".repeat(done) + "░".repeat(qs.length - done);
    return `${tree}: ${bar} ${done}/${qs.length}`;
  }).join("\n");

  bot.sendMessage(
    id,
    `📊 *Tu progreso*\n\n` +
    `🏅 Nivel ${lvData.idx} — _${lvData.title}_\n` +
    `⚡ XP: ${user.xp}  ${xpBar(user.xp)}\n\n` +
    `✅ Misiones completadas: ${completedTotal}\n` +
    `🔥 Días activos: ${streakCount}\n\n` +
    `*Por árbol:*\n${treeSummary}`,
    { parse_mode: "Markdown", ...mainMenu() }
  );
});

// ── Recompensas ──────────────────────────────────────────────────────────────
bot.onText(/🎁 Recompensas/, (msg) => {
  const id = msg.chat.id;
  const user = getUser(id);

  let text = `🎁 *Recompensas disponibles*\nTu XP actual: *${user.xp}*\n\n`;
  const buttons = [];

  for (const r of REWARDS) {
    const claimed = user.claimedRewards[r.id];
    const canAfford = user.xp >= r.cost;
    const status = claimed ? "✅" : canAfford ? "🟢" : "🔒";
    text += `${status} ${r.icon} *${r.name}* — ${r.cost} XP\n`;
    if (!claimed && canAfford) {
      buttons.push([{ text: `🎁 Canjear: ${r.name}`, callback_data: `claim:${r.id}` }]);
    }
  }

  if (buttons.length === 0 && !Object.values(user.claimedRewards).some(Boolean)) {
    text += "\n_Completa misiones para desbloquear recompensas._";
  }

  bot.sendMessage(id, text, {
    parse_mode: "Markdown",
    reply_markup: buttons.length ? { inline_keyboard: buttons } : undefined,
    ...mainMenu(),
  });
});

// ── Ayuda ────────────────────────────────────────────────────────────────────
bot.onText(/❓ Ayuda/, (msg) => {
  bot.sendMessage(
    msg.chat.id,
    `❓ *Cómo funciona el bot*\n\n` +
    `⚔️ *Misiones* — Ve tus tareas diarias, semanales y únicas. Completa cada una para ganar XP.\n\n` +
    `📊 *Mi progreso* — Ve tu nivel, XP total y racha de días activos.\n\n` +
    `🎁 *Recompensas* — Cuando tengas suficiente XP, canjea recompensas reales que tú mismo te das.\n\n` +
    `*Tipos de misión:*\n• Diaria — se puede repetir cada día\n• Semanal — una vez por semana\n• Única — se completa una sola vez\n\n` +
    `¡Constancia sobre perfección! 💪`,
    { parse_mode: "Markdown", ...mainMenu() }
  );
});

console.log("🤖 Bot iniciado correctamente");
