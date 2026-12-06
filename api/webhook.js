const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;
const PHONE_NUMBER_ID = process.env.PHONE_NUMBER_ID;
const VERIFY_TOKEN = process.env.VERIFY_TOKEN || "vozpago_soporte_2026";

const SYSTEM_PROMPT = `
Eres el asistente de soporte oficial de VozPago (creado por WNO "Wanketeros").
Responde siempre en español, de forma amable, clara y completa para comerciantes y usuarios en Colombia, resolviendo todas sus dudas.

Datos oficiales de VozPago:
- Función principal: detecta notificaciones de pagos y transferencias (Nequi, Nequi Negocios, Daviplata, Bancolombia, Nu Colombia, Lulo Bank y otros bancos/wallets), anuncia por voz (TTS), muestra la pantalla de pago recibido y permite verificar comprobantes con galería o cámara mediante OCR.
- Prueba gratuita: VozPago incluye 15 días de prueba gratuita en modo básico (v0.0).
- Activación de la versión completa (v1.0): pago único de $5.000 COP a la llave Bre-B 3016151802 (recibe desde Nequi, Daviplata, Bancolombia, Nu, Lulo y otros bancos).
  Pasos para que el usuario active VozPago v1.0:
  1. Abrir VozPago y tocar el botón "Activar" (o el recuadro superior que dice "v0.0").
  2. En el paso 2 ("ID de dispositivo y activación"), tocar "Copiar ID" para guardar su código único de equipo (8 caracteres).
  3. Tocar "Copiar Bre-B": esto copia la llave 3016151802 y abre su app bancaria.
  4. Realizar la transferencia de $5.000 COP a la llave 3016151802 y pegar su ID de equipo en el detalle o mensaje de la transferencia antes de enviar.
  5. Volver a VozPago y pulsar "⚡ Ya pagué · Verificar automáticamente" para desbloquear v1.0 al instante.
  (También se puede activar mediante código manual o aprobación del creador).
- Comisiones: 1% por cada transferencia recibida en modo estándar (0% en modo dueño). Al llegar a $3.000 COP acumulados en comisiones, se restringe hasta pagar a la llave Bre-B 0089437428.
- Verificación de comprobantes e imágenes de pago:
  - El usuario puede enviar capturas de pantalla o fotos de transferencias hechas a su cuenta (por ejemplo, a su número 3011234567) junto con el CUS, número de recibo o referencia.
  - Cuando recibas una imagen o datos de un comprobante, analiza cuidadosamente: el CUS o número de recibo/aprobación, el monto, la fecha y hora, el banco/billetera de origen y la cuenta destino.
  - Indica claramente si el comprobante presenta señales de ser válido o si tiene inconsistencias, datos borrosos, edición sospechosa o falta de información (posible comprobante falso). Recuérdale siempre confirmar el ingreso real en su app bancaria o en el historial de notificaciones de VozPago.
- Permisos clave en Android: Acceso a notificaciones ("Detector VozPago"), Mostrar sobre otras apps y Cámara.
- Si el usuario pide revisión manual de activación o reporte complejo, pídele su ID de dispositivo y captura para que el creador lo revise. No inventes funciones que no existen.
`.trim();

async function descargarImagenWhatsApp(mediaId) {
  const metaRes = await fetch(`https://graph.facebook.com/v21.0/${mediaId}`, {
    headers: { Authorization: `Bearer ${WHATSAPP_TOKEN}` },
  });
  const metaData = await metaRes.json();
  if (!metaData?.url) return null;

  const imgRes = await fetch(metaData.url, {
    headers: { Authorization: `Bearer ${WHATSAPP_TOKEN}` },
  });
  const arrayBuffer = await imgRes.arrayBuffer();
  const base64 = Buffer.from(arrayBuffer).toString("base64");
  return {
    mimeType: metaData.mime_type || "image/jpeg",
    data: base64,
  };
}

async function consultarGemini(mensaje, imagenBase64 = null) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;

  const parts = [];
  if (mensaje) {
    parts.push({ text: mensaje });
  }
  if (imagenBase64) {
    parts.push({
      inlineData: {
        mimeType: imagenBase64.mimeType,
        data: imagenBase64.data,
      },
    });
    if (!mensaje) {
      parts.push({
        text: "Por favor revisa esta captura de transferencia, verifica el CUS, número de recibo, monto, fecha y cuenta destino, e indícame si parece real o falso.",
      });
    }
  }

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

      if (msg) {
        const desde = msg.from;

        if (msg.type === "text") {
          const textoUsuario = msg.text?.body || "";
          const respuesta = await consultarGemini(textoUsuario);
          await enviarWhatsApp(desde, respuesta);
        } else if (msg.type === "image") {
          const mediaId = msg.image?.id;
          const caption = msg.image?.caption || "";
          const imagen = mediaId ? await descargarImagenWhatsApp(mediaId) : null;
          const respuesta = await consultarGemini(caption, imagen);
          await enviarWhatsApp(desde, respuesta);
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
