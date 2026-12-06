export default async function handler(req, res) {
  if (req.method === "GET") {
    return res.status(200).json({
      ok: true,
      service: "VozPago Soporte Telegram",
      scriptVersion: "v2-oficial",
      bot: "@vozpago_soporte_bot",
      defaultDeviceId: "D31AA403",
      model: "gemini-3.5-flash-lite",
      const GEMINI_API_KEY = process.env.GEMINI_API_KEY; AIzaSyBxhKouIBJQCIAA_miaBx0W5_9Ns_BCDAc
    });
  }

  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method Not Allowed" });
  }

  const botToken =
    process.env.TELEGRAM_BOT_TOKEN ||
    "9132331133:AAGXtOdqS2hpm-gubSH72kuAZQOlFSQU_po";
  const geminiApiKey = process.env.GEMINI_API_KEY;

  if (!botToken) {
    return res.status(500).json({ ok: false, error: "Falta TELEGRAM_BOT_TOKEN" });
  }

  if (!geminiApiKey) {
    return res.status(500).json({ ok: false, error: "Falta GEMINI_API_KEY" });
  }

  try {
    const update = req.body || {};

    // Ignorar mensajes editados para no generar respuestas duplicadas
    if (update.edited_message && !update.message) {
      return res.status(200).json({ ok: true, ignoredEditedMessage: true });
    }

    const message = update.message;

    if (!message || !message.chat || !message.chat.id) {
      return res.status(200).json({ ok: true, ignored: true });
    }

    const chatId = message.chat.id;
    const rawText = typeof message.text === "string" ? message.text.trim() : "";
    const firstName = message.from?.first_name || "comerciante";

    if (!rawText) {
      await sendTelegramMessage(
        botToken,
        chatId,
        `Hola ${firstName}, envíame tu consulta por texto (activación por Bre-B, descarga APK, comisiones/tope, permisos Android, relay EMISOR/RECEPTOR o verificación OCR) e incluye tu ID de dispositivo (ej. D31AA403).`
      );
      return res.status(200).json({ ok: true });
    }

    if (rawText === "/start") {
      await sendTelegramMessage(
        botToken,
        chatId,
        `¡Hola ${firstName}! Soy el asistente de soporte oficial de *VozPago* (creado por WNO "Wanketeros") para comercios en Colombia.\n\n` +
          `• *Descarga:* APK oficial en Android desde la pagina web https://vozpago.vercel.app/ (no por Google Play Store).\n` +
          `• *Activación:* pago único de *$5.000 COP* a la llave Bre-B *3016151802* indicando el ID único del dispositivo (ej. *D31AA403*) o código manual / aprobación del creador.\n` +
          `• *Comisiones:* *1%* en modo estándar (*0%* en modo dueño); tope acumulado de *$3.000 COP* hasta pagar a la llave Bre-B *3016151802*.\n` +
          `• *Relay:* modo *EMISOR / RECEPTOR* con código de caja.\n\n` +
          `Escríbeme tu duda.`
      );
      return res.status(200).json({ ok: true });
    }

    const replyText = await askGeminiSupport(geminiApiKey, rawText, firstName);
    await sendTelegramMessage(botToken, chatId, replyText);

    return res.status(200).json({ ok: true });
  } catch (error) {
    console.error("Error en webhook de Telegram:", error);
    return res.status(200).json({ ok: true, errorHandled: true });
  }
}

async function askGeminiSupport(apiKey, userMessage, firstName) {
  const systemInstruction =
    `Eres el asistente de soporte oficial de VozPago (creado por WNO "Wanketeros").\n` +
    `Responde siempre en español, de forma amable, breve y clara, pensando en comerciantes y usuarios en Colombia.\n` +
    `IMPORTANTE: Obedece estrictamente estas reglas oficiales y NO digas "planes accesibles", "Google Play Store" ni "iOS".\n\n` +
    `Reglas y datos oficiales de VozPago:\n` +
    `- Función principal: detecta notificaciones de pagos/transferencias (Nequi, Nequi Negocios, Daviplata, Bancolombia, Nu Colombia, Lulo Bank y otros bancos/wallets), anuncia por voz (TTS), muestra la pantalla de pago recibido y permite verificar capturas o fotos con cámara mediante OCR contra el historial.\n` +
    `- Descarga y plataforma: aplicación Android distribuida mediante APK (VozPago-v1.0.apk), NO se descarga desde Google Play Store.\n` +
    `- Activación: pago único de $5.000 COP a la llave Bre-B 3016151802, indicando el ID único del dispositivo (ejemplo de ID: D31AA403), o mediante código de activación manual / aprobación del creador.\n` +
    `- Comisiones y bloqueo: aplica una comisión del 1% sobre transferencias en modo estándar (0% en modo dueño). Si el acumulado alcanza el tope de $3.000 COP, se restringe hasta pagar a la llave Bre-B 3016151802.\n` +
    `- Permisos necesarios en Android:\n` +
    `  1) Acceso a notificaciones ("Detector VozPago") para leer pagos entrantes.\n` +
    `  2) Mostrar sobre otras apps ("SYSTEM_ALERT_WINDOW") y notificaciones para que el aviso suba al frente.\n` +
    `  3) Cámara para escanear comprobantes y permiso de instalar apps desconocidas solo cuando el usuario decida instalar una actualización APK.\n` +
    `- Relay: permite enviar/recibir avisos entre dispositivos usando modo EMISOR / RECEPTOR y código de caja.\n` +
    `- Límites del sistema Android: no se puede desactivar Google Play Protect desde la app ni instalar APKs 100% en silencio sin confirmación del sistema.\n\n` +
    `Si el usuario pide un reembolso, reporta un error de cuenta o un caso que requiera revisión manual del creador, indícale que deje su ID de dispositivo, comprobante o detalle y espere atención humana. No inventes precios, llaves ni funciones que no existan.`;

  const prompt = `Usuario (${firstName}): ${userMessage}`;

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(
      apiKey
    )}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemInstruction }],
        },
        contents: [
          {
            role: "user",
            parts: [{ text: prompt }],
          },
        ],
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 550,
        },
      }),
    }
  );

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`Gemini API ${response.status}: ${errorBody}`);
  }

  const data = await response.json();
  const candidateText = data?.candidates?.[0]?.content?.parts
    ?.map((part) => part.text || "")
    .join("")
    .trim();

  return (
    candidateText ||
    "Hola, soy el soporte oficial de VozPago. Por favor indícame tu consulta y el ID de tu dispositivo (ej. D31AA403) para ayudarte."
  );
}

async function sendTelegramMessage(botToken, chatId, text) {
  const safeText = text.length > 4000 ? `${text.slice(0, 3990)}...` : text;

  const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      chat_id: chatId,
      text: safeText,
      parse_mode: "Markdown",
    }),
  });

  if (!response.ok) {
    await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        chat_id: chatId,
        text: safeText,
      }),
    });
  }
}
