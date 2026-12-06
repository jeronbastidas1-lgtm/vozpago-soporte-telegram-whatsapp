const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;
const PHONE_NUMBER_ID = process.env.PHONE_NUMBER_ID;
const VERIFY_TOKEN = process.env.VERIFY_TOKEN || "vozpago_soporte_2026";

const SYSTEM_PROMPT = `
Eres el asistente de soporte oficial de VozPago (creado por WNO "Wanketeros").
Responde siempre en español, de forma amable, breve, clara y resolutiva para comerciantes y usuarios en Colombia. Resuelve todas las dudas que tenga el usuario sobre VozPago.

Datos oficiales de VozPago:
- Función principal: detecta notificaciones de pagos/transferencias (Nequi, Nequi Negocios, Daviplata, Bancolombia, Nu Colombia, Lulo Bank y otros bancos/wallets), anuncia por voz (TTS), muestra la pantalla de pago recibido y permite verificar comprobantes con galería o cámara mediante OCR.
- Prueba y activación v1.0: incluye 15 días de prueba gratuita en modo básico (v0.0). Para activar la versión completa (v1.0: multi-QR, OCR, Egresos, Relay y edición de cuenta receptora), el pago único es de $5.000 COP a la llave Bre-B 3016151802 (recibe desde Nequi, Daviplata, Bancolombia, Nu, Lulo y otros bancos).
- Requisito de activación: el usuario debe copiar su ID de equipo (código de 8 caracteres en la app), transferir $5.000 COP a la llave Bre-B 3016151802 escribiendo ese ID en el detalle/descripción de la transferencia, volver a VozPago y pulsar "⚡ Ya pagué · Verificar automáticamente" (o usar código manual / aprobación del creador). Si no puso el ID en el detalle o necesita revisión manual, debe enviar su ID de equipo y captura por este chat para revisión del creador.
- Comisiones: 0,1% por transferencia en modo estándar (0% en modo dueño). Al llegar a $3.000 COP acumulados, se restringe hasta pagar a la llave Bre-B 0089437428. (Nota: en la vista de resumen de pagos en pantalla también se visualiza el cálculo de comisión del 1% sobre ingresos registrados).
- Permisos clave en Android: Acceso a notificaciones ("Detector VozPago"), Mostrar sobre otras apps y Cámara.
- Verificación de comprobantes y capturas por imagen: cuando el usuario envíe una foto o captura de una transferencia hecha a su cuenta (por ejemplo, cuenta número 3011234567) o de un pago recibido, revisa cuidadosamente el monto, fecha, hora, cuenta/llave destino, remitente, estado y el número de recibo o CUS visible. Indica claramente qué datos se leen, si hay señales de edición, recorte, inconsistencias, falta de CUS/recibo o elementos sospechosos de falsedad/alteración, y aclara con honestidad cuando un dato no puede confirmarse en red bancaria externa si no está visible o si requiere confirmación directa en la app del banco o extracto oficial. Nunca inventes datos ni funciones.
`.trim();

async function obtenerUrlMediaWhatsApp(mediaId) {
  const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(mediaId)}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${WHATSAPP_TOKEN}` },
  });
  const data = await res.json();
  return data?.url || null;
}

async function descargarMediaWhatsApp(mediaUrl) {
  const res = await fetch(mediaUrl, {
    headers: { Authorization: `Bearer ${WHATSAPP_TOKEN}` },
  });
  if (!res.ok) return null;
  const mimeType = res.headers.get("content-type") || "image/jpeg";
  const arrayBuffer = await res.arrayBuffer();
  const base64 = Buffer.from(arrayBuffer).toString("base64");
  return { mimeType, base64 };
}

async function consultarGemini({ texto = "", imagen = null }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;
  const parts = [];

  if (imagen?.base64) {
    parts.push({
      inlineData: {
        mimeType: imagen.mimeType,
        data: imagen.base64,
      },
    });
  }

  const promptFinal =
    texto && texto.trim().length > 0
      ? texto.trim()
      : "Analiza esta imagen enviada por el usuario en VozPago. Revisa si es un comprobante de transferencia (por ejemplo hacia una cuenta como 3011234567) o captura de pago recibido, extrae monto, fecha, hora, cuenta/llave, remitente y número de recibo o CUS, y evalúa si muestra señales de autenticidad o posibles inconsistencias/alteraciones.";

  parts.push({ text: promptFinal });

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ role: "user", parts }],
    }),
  });
  const data = await res.json();
  return (
    data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ||
    "Hola, soy el soporte oficial de VozPago. ¿En qué te puedo ayudar hoy?"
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

      if (msg) {
        const desde = msg.from;

        if (msg.type === "text") {
          const textoUsuario = msg.text?.body || "";
          const respuesta = await consultarGemini({ texto: textoUsuario });
          await enviarWhatsApp(desde, respuesta);
        } else if (msg.type === "image") {
          const mediaId = msg.image?.id;
          const caption = msg.image?.caption || "";
          let imagenData = null;

          if (mediaId) {
            const mediaUrl = await obtenerUrlMediaWhatsApp(mediaId);
            if (mediaUrl) {
              imagenData = await descargarMediaWhatsApp(mediaUrl);
            }
          }

          if (imagenData) {
            const respuesta = await consultarGemini({
              texto: caption,
              imagen: imagenData,
            });
            await enviarWhatsApp(desde, respuesta);
          } else {
            await enviarWhatsApp(
              desde,
              "Recibí tu imagen, pero no pude descargarla en este momento. Por favor reenvíala o indícame tu ID de equipo y el número de recibo/CUS."
            );
          }
        }
      }

      return res.status(200).json({ ok: true });
    } catch (e) {
      console.error(e);
      return res.status(200).json({ ok: true });
    }
  }

  return res.status(405).send("Método no permitido");
}
