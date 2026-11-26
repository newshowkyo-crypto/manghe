// LOOP-K N29（G-62）：合规文档种子。按 type INSERT … ON CONFLICT(type) DO NOTHING——
// 重复执行不覆盖运营在后台改过的内容。直接运行必须显式指定 MX_DB_PATH（不设默认值，G-06/G-90）。
// N29 灌入 terms/privacy 两篇；N30 追加三篇；N31 追加 FAQ 与活动规则两个家族。
const { getDB } = require('../lib/db');

const DOCS = [
  {
    type: 'terms', sort: 1,
    title: 'Términos y condiciones',
    content: [
      '<!-- pendiente de revisión legal -->',
      '<h2>1. Naturaleza del servicio</h2>',
      '<p>Este sitio opera una tienda en línea de <strong>cajas misteriosas</strong> (caja misteriosa). Cada caja contiene <strong>premios reales</strong>; la composición exacta de cada caja y la probabilidad de cada premio están publicadas en la página del producto. La compra de una caja misteriosa es la compra de un producto físico o digital sorpresa: <strong>no se garantiza la obtención de un premio específico</strong>, y las probabilidades de cada premio son fijas y verificables.</p>',
      '<h2>2. Edad mínima</h2>',
      '<p>El servicio está dirigido exclusivamente a personas <strong>mayores de 18 años</strong>. Al registrarte declaras bajo tu responsabilidad que tienes al menos 18 años. Podremos solicitar identificación oficial para verificar la edad.</p>',
      '<h2>3. Saldos</h2>',
      '<p>El saldo de tu cuenta tiene dos partes:</p>',
      '<ul>',
      '<li><strong>Saldo de compra (no retirable)</strong>: lo forman tus recargas y los bonos o recompensas que otorgue el sitio. Este saldo se usa exclusivamente para comprar cajas misteriosas y cubrir servicios asociados (por ejemplo, el envío) y <strong>no puede retirarse</strong>.</li>',
      '<li><strong>Saldo retirable</strong>: se forma únicamente por el reciclaje de premios (el sitio compra tus premios a una tasa entre {{cfg.recycle_rate_min}} y {{cfg.recycle_rate_max}} de su valor de referencia) y puede retirarse por SPEI a una CLABE propia, aplicando una comisión de {{cfg.cashout_fee}} por retiro y un mínimo de {{cfg.cashout_min}}. Para retiros iguales o superiores a {{cfg.kyc_threshold}} se requiere verificación de identidad.</li>',
      '</ul>',
      '<h2>4. Entrega de premios</h2>',
      '<p>Los premios digitales se entregan como códigos de canje en tu bodega, disponibles de inmediato. Los premios físicos se envían a direcciones dentro de México; el plazo de entrega es de {{cfg.shipping_eta_days}} hábiles y el envío aplica una tarifa de {{cfg.shipping_fee}}, sin costo cuando el valor del premio alcanza {{cfg.shipping_free_threshold}}.</p>',
      '<h2>5. Usos prohibidos</h2>',
      '<p>Está prohibido: usar el servicio si eres menor de 18 años; crear cuentas duplicadas o con datos ajenos; abusar de bonos o promociones mediante cuentas, dispositivos o medios de pago vinculados; intentar lavar el saldo de compra hacia el saldo retirable; y cualquier uso contrario a la ley. El incumplimiento puede llevar a la suspensión o cierre de la cuenta y a la retención de saldos obtenidos de forma irregular.</p>',
      '<h2>6. Limitación de responsabilidad</h2>',
      '<p>El servicio se ofrece «tal cual». No respondemos por daños indirectos derivados de interrupciones del servicio, fallos de terceros (pagos, mensajería) o del uso indebido de la cuenta. Nuestra responsabilidad máxima, cuando la ley lo permita, se limita al importe de las compras realizadas en los 30 días previos al incidente.</p>',
      '<h2>7. Ley aplicable y controversias</h2>',
      '<p>Estos términos se rigen por las leyes de los Estados Unidos Mexicanos. Cualquier controversia se resolverá ante los tribunales competentes de la Ciudad de México, salvo fuero distinto que resulte aplicable.</p>',
      '<h2>8. Contacto</h2>',
      '<p><strong>[razón social]</strong> · <strong>[correo de contacto]</strong> · <strong>[dirección fiscal]</strong></p>',
    ].join('\n'),
  },
  {
    type: 'privacy', sort: 2,
    title: 'Aviso de privacidad',
    content: [
      '<!-- pendiente de revisión legal -->',
      '<p>Este aviso de privacidad describe cómo <strong>[razón social]</strong> («nosotros») recaba, usa y protege tus datos personales, conforme a la Ley Federal de Protección de Datos Personales en Posesión de los Particulares (LFPDPPP).</p>',
      '<h2>1. Datos que recabamos y finalidades</h2>',
      '<ul>',
      '<li><strong>Número de celular</strong>: para crear tu cuenta, autenticarte y comunicaciones del servicio.</li>',
      '<li><strong>Dispositivo y suscripción a notificaciones</strong>: para seguridad de la cuenta y enviarte notificaciones push que hayas aceptado.</li>',
      '<li><strong>Parámetros de atribución de publicidad</strong> (fuente de tráfico, campaña): para medir nuestras campañas de marketing.</li>',
      '<li><strong>Dirección de entrega</strong> (nombre, calle, colonia, código postal, municipio, estado, teléfono): para enviar los premios físicos que adquieras.</li>',
      '<li><strong>Imagen de identificación oficial</strong>: únicamente cuando lo exige la verificación de identidad para retiros (prevención de fraude y cumplimiento, LFPIORPI). Solo personal autorizado puede consultarla.</li>',
      '</ul>',
      '<h2>2. Conservación</h2>',
      '<p>Las configuraciones de probabilidad y los registros de premios otorgados se conservan <strong>no menos de 3 años</strong>. Los demás datos se conservan mientras exista la cuenta o lo exija la ley.</p>',
      '<h2>3. Terceros con quien compartimos datos</h2>',
      '<p>Compartimos datos, en la medida necesaria para el servicio, con: <strong>procesadores de pago</strong> (para procesar recargas y retiros), <strong>proveedor de mensajes SMS</strong> (envío de códigos de verificación), <strong>empresas de paquetería</strong> (entrega de premios físicos) y <strong>proveedores de notificaciones push</strong>. No vendemos tus datos personales.</p>',
      '<h2>4. Derechos ARCO y revocación</h2>',
      '<p>Puedes solicitar acceso, rectificación, cancelación u oposición respecto de tus datos, así como revocar el consentimiento, escribiendo a <strong>[correo de contacto]</strong>. Responderemos en los plazos que marca la ley.</p>',
      '<h2>5. Cookies y almacenamiento local</h2>',
      '<p>Usamos cookies y almacenamiento local del navegador para mantener tu sesión, recordar tus preferencias (por ejemplo, idioma) y medir el rendimiento del sitio. Puedes borrarlas desde tu navegador; hacerlo puede requerir iniciar sesión de nuevo.</p>',
      '<h2>6. Cambios a este aviso</h2>',
      '<p>Publicaremos aquí cualquier actualización, indicando la fecha de la última revisión.</p>',
    ].join('\n'),
  },
  {
    type: 'adult_self_exclusion', sort: 3,
    title: 'Mayoría de edad y autoexclusión',
    content: [
      '<!-- pendiente de revisión legal -->',
      '<h2>1. Mayoría de edad</h2>',
      '<p>Este sitio está dirigido exclusivamente a <strong>personas mayores de 18 años</strong>. El registro exige confirmar de forma activa la mayoría de edad; no se crea ninguna cuenta sin esa confirmación. Podemos pedir identificación oficial para verificarla.</p>',
      '<h2>2. ¿Qué es la autoexclusión?</h2>',
      '<p>La autoexclusión es una herramienta de juego responsable: te permite cerrar voluntariamente tu acceso al servicio durante un periodo que tú eliges, sin posibilidad de revertirlo mientras dure.</p>',
      '<h2>3. Cómo activarla</h2>',
      '<p>Entra en <strong>Mi cuenta → Cuenta y seguridad → Autoexclusión</strong>, elige el plazo y confirma. Puedes elegir <strong>30 días, 90 días o permanente</strong>.</p>',
      '<h2>4. Efectos de la autoexclusión</h2>',
      '<ul>',
      '<li>Durante el periodo de exclusión <strong>no puedes iniciar sesión, recargar, abrir cajas ni solicitar retiros</strong>.</li>',
      '<li><strong>No puedes desactivarla antes de tiempo</strong>: la exclusión con plazo vence automáticamente y el acceso se restaura; la exclusión permanente solo se revisa contactando al soporte para gestionar el cierre de cuenta.</li>',
      '<li>Tus saldos permanecen en la cuenta: el saldo de compra conserva su vigencia y el saldo retirable puede gestionarse contactando al soporte durante la exclusión.</li>',
      '</ul>',
      '<h2>5. Ayuda</h2>',
      '<p>Si sientes que el juego deja de ser una diversión, activa la autoexclusión y busca apoyo profesional. Nuestro servicio de atención está disponible en <strong>[correo de contacto]</strong>.</p>',
    ].join('\n'),
  },
  {
    type: 'fairness', sort: 4,
    title: 'Probabilidades transparentes',
    content: [
      '<!-- pendiente de revisión legal -->',
      '<h2>1. Probabilidades publicadas</h2>',
      '<p>Cada caja misteriosa publica la <strong>probabilidad exacta de cada premio</strong> en su página de detalle, en la sección de probabilidades (ruta /fair/box/&lt;número de caja&gt;). Las probabilidades son fijas y no cambian durante una tirada.</p>',
      '<h2>2. Verificación (provably fair)</h2>',
      '<p>El <strong>hash del server seed</strong> se publica antes de las tiradas; después puedes recomputar el resultado de cada apertura en la página de verificación (ruta /fair/verify) combinando el server seed, tu client seed y el número de tirada. Así cualquier resultado es auditables por ti mismo.</p>',
      '<h2>3. Conservación de registros</h2>',
      '<p>Las configuraciones de probabilidad y los registros de premios otorgados se conservan <strong>no menos de 3 años</strong>.</p>',
      '<h2>4. Reciclaje de premios</h2>',
      '<p>Si reciclas un premio, el sitio lo compra a una tasa entre <strong>{{cfg.recycle_rate_min}} y {{cfg.recycle_rate_max}}</strong> de su valor de referencia. La tasa de cada premio se muestra antes de confirmar.</p>',
      '<h2>5. Qué no garantiza el servicio</h2>',
      '<p>Comprar una caja misteriosa es comprar un producto sorpresa: <strong>no se garantiza obtener un premio específico</strong> ni un valor concreto. Cada caja contiene premios reales con probabilidades publicadas; el resultado es aleatorio y verificable.</p>',
      '<h2>6. Garantía acumulativa</h2>',
      '<p>Las cajas con garantía acumulativa otorgan un premio de alto valor al alcanzarse el número de tiradas publicado en la caja; el contador es visible en la página de la caja.</p>',
    ].join('\n'),
  },
  {
    type: 'purchase_shipping', sort: 5,
    title: 'Términos de compra y envío',
    content: [
      '<!-- pendiente de revisión legal -->',
      '<h2>1. La compra</h2>',
      '<p>Recargar saldo compra <strong>saldo de compra (no retirable)</strong>: sirve para abrir cajas misteriosas y cubrir servicios asociados. Los bonos y recompensas del sitio también entran a este saldo y <strong>no pueden retirarse</strong>.</p>',
      '<h2>2. Premios digitales</h2>',
      '<p>Los premios digitales se entregan como <strong>códigos de canje</strong> en tu bodega, disponibles de inmediato tras la apertura.</p>',
      '<h2>3. Envío de premios físicos</h2>',
      '<ul>',
      '<li>Requisitos: dirección dentro de México, <strong>código postal de 5 dígitos</strong> y <strong>teléfono de 10 dígitos</strong>.</li>',
      '<li>Plazo de entrega: <strong>{{cfg.shipping_eta_days}} hábiles</strong> desde la creación de la guía.</li>',
      '<li>Tarifa de envío: <strong>{{cfg.shipping_fee}}</strong>; sin costo cuando el valor del premio alcanza <strong>{{cfg.shipping_free_threshold}}</strong>. La tarifa se descuenta del saldo de compra.</li>',
      '</ul>',
      '<h2>4. Reciclaje y retiro</h2>',
      '<p>Puedes reciclar tus premios a una tasa entre <strong>{{cfg.recycle_rate_min}} y {{cfg.recycle_rate_max}}</strong> de su valor de referencia; el monto pasa a tu <strong>saldo retirable</strong>. El retiro se hace por SPEI a una <strong>CLABE propia</strong>, con comisión de <strong>{{cfg.cashout_fee}}</strong> y monto mínimo de <strong>{{cfg.cashout_min}}</strong>; para montos iguales o superiores a <strong>{{cfg.kyc_threshold}}</strong> se requiere verificación de identidad. El tiempo de acreditación es el que muestra la página de retiro al momento de la solicitud.</p>',
      '<h2>5. Contacto</h2>',
      '<p><strong>[razón social]</strong> · <strong>[correo de contacto]</strong></p>',
    ].join('\n'),
  },
];

/** 写库：按 type INSERT … ON CONFLICT DO NOTHING。返回 { inserted, skipped } */
function run(db) {
  const ins = db.prepare(`INSERT INTO agreement (type, title, content, sort, status) VALUES (?, ?, ?, ?, 1) ON CONFLICT(type) DO NOTHING`);
  let inserted = 0, skipped = 0;
  const tx = db.transaction(() => {
    for (const d of DOCS) {
      const r = ins.run(d.type, d.title, d.content, d.sort);
      if (r.changes > 0) inserted++; else skipped++;
    }
  });
  tx();
  return { inserted, skipped };
}

module.exports = { DOCS, run };

if (require.main === module) {
  if (!process.env.MX_DB_PATH) {
    console.error('未指定 MX_DB_PATH：该种子必须显式指定目标库路径，不设默认值（拒绝运行）');
    process.exit(1);
  }
  const db = getDB();
  const r = run(db);
  console.log(`[seed-legal-docs] nuevos: ${r.inserted}, omitidos: ${r.skipped}`);
}
