const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;
const PHONE_NUMBER_ID = process.env.PHONE_NUMBER_ID;
const VERIFY_TOKEN = process.env.VERIFY_TOKEN || "vozpago_soporte_2026";

const SYSTEM_PROMPT = `
Eres el asistente de soporte oficial de VozPago (creado por WNO "Wanketeros").
Responde siempre en español, de forma amable, breve y clara para comerciantes en Colombia.

Datos oficiales de VozPago:
- Función: detecta notificaciones de pagos (Nequi, Nequi Negocios, Daviplata, Bancolombia, Nu Colombia, Lulo Bank y otros bancos), anuncia por voz (TTS), muestra la pantalla de pago recibido y verifica comprobantes con galería o cámara mediante OCR.
- Activación: pago único de $1.000 COP a la llave Bre-B 0089437428 indicando el ID único del celular, o mediante código manual / aprobación del creador.
- Comisiones: 0,1% por transferencia en modo estándar (0% en modo dueño). Al llegar a $3.000 COP acumulados, se restringe hasta pagar a la llave Bre-B 0089437428.
- Permisos clave en Android: Acceso a notificaciones ("Detector VozPago"), Mostrar sobre otras apps y Cámara.
- Si el usuario pide revisión manual de activación o reporte complejo, pídele su ID de dispositivo y captura para que el creador lo revise. No inventes datos ni funciones.
`.trim();

async function consultarGemini(mensaje) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ role: "user", parts: [{ text: mensaje }] }],
    }),
  });
  const data = await res.json();
  return (
    data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ||
    "Hola, soy el soporte de VozPago. ¿En qué te puedo ayudar hoy?"
  );
}

async function enviarWhatsApp(telefonoDestino, texto) {
  const url = `https://graph.facebook.com/v21.0/${PHONE_NUMBER_ID}/messages`;
  await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${WHATSAPP_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: telefonoDestino,
      type: "text",
      text: { body: texto },
    }),
  });
}

export default async function handler(req, res) {
  if (req.method === "GET") {
    const mode = req.query["hub.mode"];
    const token = req.query["hub.verify_token"];
    const challenge = req.query["hub.challenge"];
    if (mode === "subscribe" && token === VERIFY_TOKEN) {
      return res.status(200).send(challenge);
    }
    return res.status(403).send("Token inválido");
  }

  if (req.method === "POST") {
    try {
      const entry = req.body?.entry?.[0];
      const change = entry?.changes?.[0]?.value;
      const msg = change?.messages?.[0];

      if (msg && msg.type === "text") {
        const desde = msg.from;
        const textoUsuario = msg.text?.body || "";
        const respuesta = await consultarGemini(textoUsuario);
        await enviarWhatsApp(desde, respuesta);
      }
      return res.status(200).json({ ok: true });
    } catch (e) {
      console.error(e);
      return res.status(200).json({ ok: true });
    }
  }

  return res.status(405).send("Método no permitido");
}
