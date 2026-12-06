const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;
const PHONE_NUMBER_ID = process.env.PHONE_NUMBER_ID || "1439515435916461";
const VERIFY_TOKEN = process.env.VERIFY_TOKEN || "vozpago_soporte_2026";

const SYSTEM_PROMPT = `
Eres el asistente de soporte oficial de VozPago (creado por WNO "Wanketeros").
Responde siempre en español, de forma amable, breve y clara para comerciantes y usuarios en Colombia, resolviendo cualquier duda que tengan sobre la app.

Datos oficiales de VozPago:
- Función principal: detecta notificaciones de pagos y transferencias (Nequi, Nequi Negocios, Daviplata, Bancolombia, Nu Colombia, Lulo Bank y otros bancos/wallets), anuncia por voz (TTS), muestra la pantalla de pago recibido y permite verificar capturas o fotos con cámara/galería mediante OCR contra el historial.
- Activación: pago único de $5.000 COP a la llave Bre-B 3016151802 indicando el ID único del dispositivo, o mediante código de activación manual / aprobación del creador.
- Comisiones y bloqueo: aplica una comisión del 1% sobre las transferencias en modo estándar (0% en modo dueño). Si el acumulado alcanza el tope de $3.000 COP, la app se restringe hasta pagar el saldo acumulado a la llave Bre-B 3016151802 (o 0089437428 según corresponda en tu pantalla de pago).
- Permisos clave en Android:
  1) Acceso a notificaciones ("Detector VozPago") para leer pagos entrantes.
  2) Mostrar sobre otras apps ("SYSTEM_ALERT_WINDOW") y notificaciones para que el aviso suba al frente.
  3) Cámara para escanear comprobantes e instalar apps desconocidas solo cuando el usuario decida instalar una actualización APK.
- Relay: permite enviar y recibir avisos entre dispositivos usando modo EMISOR / RECEPTOR y código de caja.
- Límites del sistema Android: no se puede desactivar Google Play Protect desde la app ni instalar APKs 100% en silencio sin confirmación del sistema.

Verificación de comprobantes e imágenes:
- El usuario puede enviar capturas o fotos de transferencias hechas a su cuenta (por ejemplo, al número 3011234567).
- Cuando recibas una imagen o datos de un recibo, revisa cuidadosamente el código CUS, número de recibo/referencia, fecha, hora, valor, entidad y cuenta destino.
- Analiza si los datos son coherentes o si hay señales de edición/falsificación (fuentes desalineadas, montos superpuestos, fechas imposibles o formatos inválidos) e indícale al usuario el resultado de la validación. Si requiere verificación bancaria oficial adicional, recuérdale validar siempre en su app bancaria o en el historial de VozPago.

Si el usuario reporta que el asistente de WhatsApp no responde:
- Indícale recargar WhatsApp Web o abrir el chat desde el celular para descartar sesión colgada, esperar 2 a 5 minutos y enviar un mensaje corto (como su ID o "hola").
- Si sigue sin responder o si pide revisión manual, reembolso o error de cuenta, pídele su ID de dispositivo, comprobante o detalle para que el creador lo revise manualmente.

No inventes precios, llaves ni funciones que no existan.
`.trim();

async function obtenerUrlMediaWhatsApp(mediaId) {
  const res = await fetch(`https://graph.facebook.com/v21.0/${mediaId}`, {
    headers: { Authorization: `Bearer ${WHATSAPP_TOKEN}` },
  });
  if (!res.ok) {
    console.error("Error obteniendo media de WhatsApp:", res.status, await res.text());
    return null;
  }
  const data = await res.json();
  return data?.url || null;
}

async function descargarImagenBase64(url) {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${WHATSAPP_TOKEN}` },
  });
  if (!res.ok) {
    console.error("Error descargando imagen de WhatsApp:", res.status, await res.text());
    return null;
  }
  const arrayBuffer = await res.arrayBuffer();
  const mimeType = res.headers.get("content-type") || "image/jpeg";
  const base64 = Buffer.from(arrayBuffer).toString("base64");
  return { base64, mimeType };
}

async function consultarGemini(mensaje, imagen = null) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;

  const parts = [];
  if (mensaje) {
    parts.push({ text: mensaje });
  }
  if (imagen) {
    parts.push({
      inlineData: {
        mimeType: imagen.mimeType,
        data: imagen.base64,
      },
    });
  }

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ role: "user", parts }],
    }),
  });

  if (!res.ok) {
    console.error("Error de Gemini API:", res.status, await res.text());
    return "Hola, soy el soporte de VozPago. En este momento tuve un problema técnico al consultar la respuesta; por favor intenta de nuevo o deja tu ID de dispositivo para atención manual.";
  }

  const data = await res.json();
  return (
    data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ||
    "Hola, soy el soporte de VozPago. ¿En qué te puedo ayudar hoy?"
  );
}

async function enviarWhatsApp(telefonoDestino, texto) {
  const url = `https://graph.facebook.com/v21.0/${PHONE_NUMBER_ID}/messages`;
  const res = await fetch(url, {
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

  if (!res.ok) {
    console.error("Error enviando mensaje por WhatsApp API:", res.status, await res.text());
  } else {
    console.log("Mensaje enviado correctamente a:", telefonoDestino);
  }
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
      console.log("Webhook POST recibido:", JSON.stringify(req.body));

      const entry = req.body?.entry?.[0];
      const change = entry?.changes?.[0]?.value;
      const msg = change?.messages?.[0];

      if (msg) {
        const desde = msg.from;

        if (msg.type === "text") {
          const textoUsuario = msg.text?.body || "";
          console.log("Mensaje de texto de", desde, ":", textoUsuario);
          const respuesta = await consultarGemini(textoUsuario);
          await enviarWhatsApp(desde, respuesta);
        } else if (msg.type === "image") {
          const mediaId = msg.image?.id;
          const caption =
            msg.image?.caption ||
            "Por favor revisa este comprobante (CUS, número de recibo, cuenta destino y si parece real o alterado).";

          console.log("Imagen recibida de", desde, "mediaId:", mediaId);

          let imagen = null;
          if (mediaId) {
            const mediaUrl = await obtenerUrlMediaWhatsApp(mediaId);
            if (mediaUrl) {
              imagen = await descargarImagenBase64(mediaUrl);
            }
          }

          const respuesta = await consultarGemini(caption, imagen);
          await enviarWhatsApp(desde, respuesta);
        } else {
          console.log("Tipo de mensaje no manejado:", msg.type);
        }
      } else {
        console.log("Evento POST sin mensaje de usuario (posible estado o prueba):", JSON.stringify(change));
      }

      return res.status(200).json({ ok: true });
    } catch (e) {
      console.error("Excepción general en webhook:", e);
      return res.status(200).json({ ok: true });
    }
  }

  return res.status(405).send("Método no permitido");
}
