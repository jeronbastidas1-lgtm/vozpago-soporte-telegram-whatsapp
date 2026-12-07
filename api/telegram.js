const TELEGRAM_BOT_TOKEN =
  process.env.TELEGRAM_BOT_TOKEN ||
  "9244521824:AAGwe2SWXDIxD3CFo_URJYL0rWKLBBQQ_L8";

const SYSTEM_PROMPT = `
Eres el asistente de soporte oficial de VozPago (creado por WNO "Wanketeros").
Responde siempre en español, de forma amable, breve y clara para comerciantes y usuarios en Colombia, resolviendo cualquier duda que tengan sobre la app.

FORMATO DE TEXTO:
- Escribe SIEMPRE en texto plano limpio para Telegram.
- NUNCA uses asteriscos (** o *) para negritas, cursivas ni listas, ni uses markdown con almohadillas (#) o corchetes de enlace. Usa guiones (-) o viñetas simples (•) y texto normal.

PROHIBICIÓN ABSOLUTA:
- NUNCA menciones "Google Play Store", "Play Store" ni "iOS". VozPago NO está en Google Play Store.
- Cuando pregunten dónde descargar o instalar VozPago, indica SIEMPRE que se descarga directamente como APK desde la página oficial https://vozpago.vercel.app/.

Datos oficiales de VozPago:
- Descarga y sitio web oficial: la aplicación Android (APK) se descarga desde https://vozpago.vercel.app/ (nunca por Google Play Store).
- Función principal: detecta notificaciones de pagos y transferencias (Nequi, Nequi Negocios, Daviplata, Bancolombia, Nu Colombia, Lulo Bank y otros bancos/wallets), anuncia por voz (TTS), muestra la pantalla de pago recibido y permite verificar capturas o fotos con cámara/galería mediante OCR contra el historial.
- Activación: pago único de $5.000 COP a la llave Bre-B 3016151802 indicando el ID único del dispositivo (por ejemplo, si el usuario menciona o usa D31AA403, recuérdale indicar su ID único de dispositivo), o mediante código de activación manual / aprobación del creador.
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

Si el usuario reporta que el asistente no responde o pide revisión manual, reembolso o error de cuenta:
- Pídele su ID de dispositivo, comprobante o detalle para que el creador lo revise manualmente.

No inventes precios, llaves ni funciones que no existan.
`.trim();

function limpiarTextoTelegram(texto) {
  if (!texto) return texto;
  return texto
    .replace(/Google Play Store/gi, "https://vozpago.vercel.app/")
    .replace(/\bPlay Store\b/gi, "https://vozpago.vercel.app/")
    .replace(/la tienda de aplicaciones/gi, "https://vozpago.vercel.app/")
    .replace(/\*\*/g, "")
    .replace(/(^|\n)\s*\*+\s+/g, "$1• ")
    .replace(/\*+/g, "");
}

async function obtenerUrlArchivoTelegram(botToken, fileId) {
  const res = await fetch(
    `https://api.telegram.org/bot${botToken}/getFile?file_id=${encodeURIComponent(
      fileId
    )}`
  );
  if (!res.ok) {
    console.error(
      "Error obteniendo getFile de Telegram:",
      res.status,
      await res.text()
    );
    return null;
  }
  const data = await res.json();
  const filePath = data?.result?.file_path;
  if (!filePath) return null;
  return `https://api.telegram.org/file/bot${botToken}/${filePath}`;
}

async function descargarImagenDataUrl(url) {
  const res = await fetch(url);
  if (!res.ok) {
    console.error(
      "Error descargando imagen de Telegram:",
      res.status,
      await res.text()
    );
    return null;
  }
  const arrayBuffer = await res.arrayBuffer();
  const mimeType = res.headers.get("content-type") || "image/jpeg";
  const base64 = Buffer.from(arrayBuffer).toString("base64");
  return `data:${mimeType};base64,${base64}`;
}

async function consultarOpenRouter(apiKey, mensaje, imagenDataUrl = null) {
  if (!apiKey) {
    return "Hola, soy el soporte de VozPago. Falta configurar OPENROUTER_API_KEY en Vercel; por favor deja tu ID de dispositivo para atención manual.";
  }

  const userContent = [];
  if (mensaje) {
    userContent.push({ type: "text", text: mensaje });
  }
  if (imagenDataUrl) {
    userContent.push({
      type: "image_url",
      image_url: { url: imagenDataUrl },
    });
  }

  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://vozpago.vercel.app/",
      "X-Title": "VozPago Soporte Telegram",
    },
    body: JSON.stringify({
      model: "openrouter/free",
      temperature: 0.2,
      max_tokens: 650,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        {
          role: "user",
          content:
            userContent.length === 1 && userContent[0].type === "text"
              ? userContent[0].text
              : userContent,
        },
      ],
    }),
  });

  if (!res.ok) {
    const detalleError = await res.text();
    console.error("Error de OpenRouter API:", res.status, detalleError);
    return "Hola, soy el soporte de VozPago. En este momento tuve un problema técnico al consultar la respuesta; por favor intenta de nuevo o deja tu ID de dispositivo para atención manual.";
  }

  const data = await res.json();
  const textoGenerado =
    data?.choices?.[0]?.message?.content?.trim() ||
    "Hola, soy el soporte de VozPago. ¿En qué te puedo ayudar hoy?";

  return limpiarTextoTelegram(textoGenerado);
}

async function enviarTelegram(botToken, chatId, texto) {
  const textoLimpio = limpiarTextoTelegram(texto);
  const safeText =
    textoLimpio.length > 4000 ? `${textoLimpio.slice(0, 3990)}...` : textoLimpio;

  const res = await fetch(
    `https://api.telegram.org/bot${botToken}/sendMessage`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: safeText,
      }),
    }
  );

  if (!res.ok) {
    console.error(
      "Error enviando mensaje por Telegram API:",
      res.status,
      await res.text()
    );
  }
}

export default async function handler(req, res) {
  const botToken = (
    process.env.TELEGRAM_BOT_TOKEN || TELEGRAM_BOT_TOKEN
  ).trim();
  const openRouterKey = (process.env.OPENROUTER_API_KEY || "").trim();

  if (req.method === "GET") {
    return res.status(200).json({
      ok: true,
      service: "VozPago Soporte Telegram",
      scriptVersion: "v5-openrouter-free",
      bot: "@vozpago_soporte_bot",
      officialSite: "https://vozpago.vercel.app/",
      model: "openrouter/free",
    });
  }

  if (req.method === "POST") {
    try {
      const update = req.body || {};
      if (update.edited_message && !update.message) {
        return res.status(200).json({ ok: true, ignoredEditedMessage: true });
      }

      const msg = update.message;
      if (msg && msg.chat && msg.chat.id) {
        const chatId = msg.chat.id;
        const nombre = msg.from?.first_name || "comerciante";

        if (typeof msg.text === "string" && msg.text.trim()) {
          const textoUsuario = msg.text.trim();

          if (textoUsuario === "/start") {
            await enviarTelegram(
              botToken,
              chatId,
              `¡Hola ${nombre}! Soy el asistente de soporte oficial de VozPago (creado por WNO "Wanketeros") para comercios en Colombia.\n\n` +
                `• Descarga oficial: https://vozpago.vercel.app/ (APK directo para Android)\n` +
                `• Activación: pago único de $5.000 COP a la llave Bre-B 3016151802 con tu ID de dispositivo o código manual / aprobación del creador\n` +
                `• Comisiones: 1% en modo estándar (0% en modo dueño), tope de $3.000 COP\n\n` +
                `Escríbeme tu consulta o envíame la foto de un comprobante para revisarlo.`
            );
            return res.status(200).json({ ok: true });
          }

          const respuesta = await consultarOpenRouter(
            openRouterKey,
            `Usuario (${nombre}): ${textoUsuario}`
          );
          await enviarTelegram(botToken, chatId, respuesta);
        } else if (Array.isArray(msg.photo) && msg.photo.length > 0) {
          const fotoMayorResolucion = msg.photo[msg.photo.length - 1];
          const caption =
            msg.caption ||
            "Por favor revisa este comprobante (CUS, número de recibo, cuenta destino y si parece real o alterado).";

          let imagenDataUrl = null;
          const mediaUrl = await obtenerUrlArchivoTelegram(
            botToken,
            fotoMayorResolucion.file_id
          );
          if (mediaUrl) {
            imagenDataUrl = await descargarImagenDataUrl(mediaUrl);
          }

          const respuesta = await consultarOpenRouter(
            openRouterKey,
            `Usuario (${nombre}): ${caption}`,
            imagenDataUrl
          );
          await enviarTelegram(botToken, chatId, respuesta);
        }
      }

      return res.status(200).json({ ok: true });
    } catch (e) {
      console.error("Excepción general en webhook de Telegram:", e);
      return res.status(200).json({ ok: true });
    }
  }

  return res.status(405).send("Método no permitido");
}
