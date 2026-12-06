export default async function handler(req, res) {
  if (req.method === "GET") {
    return res.status(200).json({
      ok: true,
      service: "VozPago Soporte Telegram",
      bot: "@vozpago_soporte_bot",
      defaultUserId: "DC100DAA",
      model: "gemini-3.5-flash-lite",
    });
  }

  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method Not Allowed" });
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN || "9132331133:AAGXtOdqS2hpm-gubSH72kuAZQOlFSQU_po";
  const geminiApiKey = process.env.GEMINI_API_KEY;

  if (!botToken) {
    return res.status(500).json({ ok: false, error: "Falta TELEGRAM_BOT_TOKEN" });
  }

  if (!geminiApiKey) {
    return res.status(500).json({ ok: false, error: "Falta GEMINI_API_KEY" });
  }

  try {
    const update = req.body || {};
    const message = update.message || update.edited_message;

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
        `Hola ${firstName}, por ahora envíame tu consulta por texto (por ejemplo, cómo activar VozPago o validar un comprobante) e incluye tu ID si lo tienes (ej. DC100DAA).`
      );
      return res.status(200).json({ ok: true });
    }

    if (rawText === "/start") {
      await sendTelegramMessage(
        botToken,
        chatId,
        `¡Hola ${firstName}! Soy el soporte de *VozPago* (creado por WNO "Wanketeros").\n\n` +
          `Puedo ayudarte con:\n` +
          `• Activación y uso de *VozPago*\n` +
          `• Validación de comprobantes y alertas de pago (Nequi, Daviplata, Bancolombia, Nu, Lulo Bank)\n` +
          `• Registro o consulta de tu ID de soporte (ej. *DC100DAA*)\n\n` +
          `Escríbeme tu duda o envía tu ID.`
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
    `Eres el asistente oficial de soporte de VozPago, creado por WNO "Wanketeros", enfocado en comercios en Colombia. ` +
    `Responde siempre en español claro, amable, directo y práctico. ` +
    `El identificador de referencia registrado para soporte es DC100DAA. ` +
    `Ayuda a los comerciantes con dudas sobre la aplicación VozPago, detección de notificaciones de pago, anuncios por voz (TTS), verificación de comprobantes, modo EMISOR/RECEPTOR, periodo de prueba inicial o activación, y registro de ID. ` +
    `Si el usuario menciona un código o ID (como DC100DAA), confírmalo de forma útil y pídele el detalle de su consulta si no lo indicó. ` +
    `No inventes funciones técnicas que no existan y mantén las respuestas breves y fáciles de leer en Telegram.`;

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
          temperature: 0.4,
          maxOutputTokens: 600,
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
    "Recibí tu mensaje en Soporte VozPago (ID DC100DAA). Por favor cuéntame qué necesitas resolver y te ayudo paso a paso."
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
    // Reintento sin Markdown por si Gemini devuelve caracteres especiales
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
