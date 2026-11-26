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

// ───────── N31：常见问题（七类别 × 十主题，≥15 条；答案里的可配置数字用占位符） ─────────
const FAQ_TOPICS = ['recharge', 'open', 'fairness_verify', 'recycle', 'cashout_eta', 'kyc', 'shipping', 'digital_code', 'account_exclusion', 'support'];
const FAQ = [
  { type: 'faq.recharge.01', category: 'recharge', question: '¿Cómo recargo saldo?', answer: '<p>Entra en «Recarga», elige el monto y el método de pago. El saldo acreditado es <strong>saldo de compra (no retirable)</strong>: sirve para abrir cajas misteriosas y cubrir servicios asociados. Los bonos y recompensas también entran a este saldo.</p>' },
  { type: 'faq.recharge.02', category: 'recharge', question: '¿Por qué mi saldo no se puede retirar?', answer: '<p>El saldo de compra (recargas, bonos y recompensas) <strong>no es retirable</strong>. Lo único que entra a tu saldo retirable es el reciclaje de premios: el sitio compra tus premios entre {{cfg.recycle_rate_min}} y {{cfg.recycle_rate_max}} de su valor de referencia.</p>' },
  { type: 'faq.recharge.03', category: 'recharge', question: '¿Hay límite de recarga?', answer: '<p>Sí, por seguridad hay límites por operación. El monto exacto se muestra en la página de recarga antes de confirmar.</p>' },
  { type: 'faq.open.01', category: 'open', question: '¿Qué es una caja misteriosa?', answer: '<p>Es un producto sorpresa: pagas el precio de la caja y recibes uno de los premios publicados en ella, según las probabilidades exactas que están visibles en la página de cada caja. Cada caja contiene <strong>premios reales</strong>.</p>' },
  { type: 'faq.open.02', category: 'open', question: '¿Puedo elegir qué premio me toca?', answer: '<p>No. El resultado de cada apertura es aleatorio y está determinado por un mecanismo verificable; así se garantiza que nadie, ni siquiera el sitio, pueda alterar el premio después de la tirada.</p>' },
  { type: 'faq.fairness_verify.01', category: 'open', question: '¿Cómo verifico que las probabilidades son reales?', answer: '<p>Cada caja publica la probabilidad exacta de cada premio, y el <strong>hash del server seed</strong> se publica antes de las tiradas. Después puedes recomputar cualquier apertura en la página de verificación (/fair/verify) combinando el server seed, tu client seed y el número de tirada. Ver la sección «Probabilidades transparentes» para el detalle.</p>' },
  { type: 'faq.fairness_verify.02', category: 'open', question: '¿Se garantiza que me toque un premio específico?', answer: '<p>No. La compra de una caja misteriosa es la compra de un producto sorpresa: no se garantiza la obtención de un premio específico ni un valor concreto. Las cajas con garantía acumulativa otorgan un premio de alto valor al alcanzarse las tiradas publicadas.</p>' },
  { type: 'faq.recycle.01', category: 'recycle', question: '¿Qué es reciclar un premio?', answer: '<p>Es venderle el premio al sitio: recibes entre <strong>{{cfg.recycle_rate_min}}</strong> y <strong>{{cfg.recycle_rate_max}}</strong> del valor de referencia del premio, directamente en tu <strong>saldo retirable</strong>. La tasa exacta de cada premio se muestra antes de confirmar.</p>' },
  { type: 'faq.recycle.02', category: 'recycle', question: '¿Puedo reciclar cualquier premio?', answer: '<p>Los premios en estado «pendiente» pueden reciclarse. Los premios ya enviados o canjeados no. Si un premio está en proceso de envío, primero se completa o cancela ese proceso.</p>' },
  { type: 'faq.cashout_eta.01', category: 'cashout', question: '¿Cómo retiro mi saldo?', answer: '<p>En «Retirar», ingresa el monto y tu <strong>CLABE</strong> (debe ser propia). Se aplica una comisión de <strong>{{cfg.cashout_fee}}</strong> por retiro y el monto mínimo es <strong>{{cfg.cashout_min}}</strong>. El tiempo de acreditación es el que muestra la página de retiro al momento de la solicitud.</p>' },
  { type: 'faq.cashout_eta.02', category: 'cashout', question: '¿Cuánto tarda en llegar mi retiro?', answer: '<p>El tiempo de acreditación es el que muestra la página de retiro al confirmar la solicitud. Los retiros se procesan por SPEI a una CLABE propia.</p>' },
  { type: 'faq.kyc.01', category: 'cashout', question: '¿Cuándo se pide verificación de identidad?', answer: '<p>Para retiros iguales o superiores a <strong>{{cfg.kyc_threshold}}</strong> se requiere verificación de identidad: subes una identificación oficial (INE, pasaporte o residencia) y nuestro equipo la revisa. También puede solicitarse en operaciones grandes por cumplimiento legal.</p>' },
  { type: 'faq.kyc.02', category: 'cashout', question: '¿Quién puede ver mi identificación?', answer: '<p>Solo personal autorizado del equipo de cumplimiento. La imagen no tiene una dirección pública; se consulta desde el panel interno con registro de auditoría.</p>' },
  { type: 'faq.shipping.01', category: 'shipping', question: '¿Cuánto tarda el envío de un premio físico?', answer: '<p>El plazo de entrega es de <strong>{{cfg.shipping_eta_days}} hábiles</strong> desde la creación de la guía. Puedes seguir el envío desde tu bodega con el número de rastreo.</p>' },
  { type: 'faq.shipping.02', category: 'shipping', question: '¿Cuánto cuesta el envío?', answer: '<p>La tarifa es de <strong>{{cfg.shipping_fee}}</strong> y se descuenta del saldo de compra; es <strong>gratis</strong> cuando el valor del premio alcanza <strong>{{cfg.shipping_free_threshold}}</strong>. Se envía solo a direcciones dentro de México (código postal de 5 dígitos y teléfono de 10 dígitos).</p>' },
  { type: 'faq.digital_code.01', category: 'shipping', question: '¿Cómo recibo un premio digital?', answer: '<p>Los premios digitales se entregan como <strong>código de canje</strong> en tu bodega, disponible de inmediato tras la apertura. Ábrelo y cópialo para usarlo en la tienda del proveedor.</p>' },
  { type: 'faq.digital_code.02', category: 'shipping', question: 'Mi código no funciona, ¿qué hago?', answer: '<p>Verifica que lo copiaste completo y sin espacios. Si el problema continúa, contacta al soporte con el número de tu apertura; revisaremos el estado del código y te daremos uno nuevo si corresponde.</p>' },
  { type: 'faq.account_exclusion.01', category: 'account', question: '¿Cómo funciona la autoexclusión?', answer: '<p>Es una herramienta de juego responsable: en «Mi cuenta → Cuenta y seguridad → Autoexclusión» eliges <strong>30 días, 90 días o permanente</strong>. Durante la exclusión no puedes iniciar sesión, recargar, abrir cajas ni solicitar retiros, y no puedes desactivarla antes de tiempo. Las exclusiones con plazo vencen automáticamente; la permanente solo se revisa por el soporte.</p>' },
  { type: 'faq.account_exclusion.02', category: 'account', question: '¿Puedo cambiar mi número de celular?', answer: '<p>Por seguridad, el número de celular está vinculado a la cuenta al registrarse y no puede cambiarse desde la aplicación. Si perdiste el acceso, contacta al soporte.</p>' },
  { type: 'faq.support.01', category: 'support', question: '¿Cómo contacto al soporte?', answer: '<p>Usa el canal de atención dentro del sitio (botón de soporte) o escribe a <strong>[correo de contacto]</strong>. Respondemos consultas de retiros y envíos dentro de 24 horas.</p>' },
];

// ───────── N31：活动规则（每个非 popup 活动一条；参数用 {{campaign.<字段>}}） ─────────
const CAMPAIGN_RULES = [
  { campaign: 'freebox', title: 'Caja gratis al registrarte', content: '<p><strong>Requisito:</strong> crear cuenta nueva. <strong>Premio:</strong> una apertura gratuita en la caja indicada (valor {{campaign.value_cents}}). <strong>Límite:</strong> una vez por dispositivo, no acumulable con otras cajas gratis de registro.</p>' },
  { campaign: 'first_deposit_bonus', title: '100% en tu primera recarga', content: '<p><strong>Requisito:</strong> primera recarga de al menos {{campaign.min_deposit_cents}}. <strong>Premio:</strong> bono del {{campaign.bonus_rate_bps}} sobre la recarga, hasta {{campaign.max_bonus_cents}}. <strong>Límite:</strong> una vez por cuenta; el bono entra al saldo de compra (no retirable).</p>' },
  { campaign: 'first_open_cash', title: 'Saldo en tu primera apertura', content: '<p><strong>Requisito:</strong> tu primera apertura de caja. <strong>Premio:</strong> {{campaign.cash_cents}} directos a tu saldo de compra. <strong>Límite:</strong> una vez por cuenta.</p>' },
  { campaign: 'deposit_double_24h', title: '+50% extra en 24h', content: '<p><strong>Ventana:</strong> {{campaign.window_hours}} horas desde el registro. <strong>Premio:</strong> extra del {{campaign.extra_rate_bps}} sobre tu recarga, hasta {{campaign.max_extra_cents}}. <strong>Límite:</strong> una vez; entra al saldo de compra.</p>' },
  { campaign: 'deposit_tiers', title: 'Escalones de recarga', content: '<p><strong>Mecánica:</strong> por cada recarga diaria se acredita un porcentaje según el escalón alcanzado (los escalones y porcentajes se muestran en la página de recarga). <strong>Límite:</strong> frecuencia diaria por cuenta; los porcentajes están publicados en la página del evento.</p>' },
  { campaign: 'combo_multiplier', title: 'Rachas de apertura', content: '<p><strong>Mecánica:</strong> abrir varias cajas seguidas en la misma sesión sube el porcentaje de bono (los cortes y el porcentaje se muestran en pantalla, {{campaign.boost_bps}} en el primer corte). <strong>Límite:</strong> aplica solo a aperturas consecutivas en la misma sesión; el bono entra al saldo de compra.</p>' },
  { campaign: 'recycle_reopen', title: 'Recicla y abre +5%', content: '<p><strong>Requisito:</strong> reciclar un premio y abrir de nuevo dentro de {{campaign.window_minutes}} minutos. <strong>Premio:</strong> bono del {{campaign.bonus_rate_bps}} sobre el valor reciclado. <strong>Límite:</strong> el bono entra al saldo de compra y no es retirable.</p>' },
  { campaign: 'daily_free_box', title: 'Caja gratis diaria', content: '<p><strong>Requisito:</strong> permanecer en el sitio {{campaign.require_dwell_seconds}} segundos. <strong>Premio:</strong> una apertura gratuita de valor {{campaign.value_cents}}. <strong>Límite:</strong> una vez al día por cuenta.</p>' },
  { campaign: 'kol_room', title: 'Caja exclusiva KOL', content: '<p><strong>Requisito:</strong> entrar con el código de tu creador favorito. <strong>Mecánica:</strong> probabilidad de los premios de alto valor mejorada (+{{campaign.boost_bps}}) mientras dure la sala. <strong>Límite:</strong> solo saldas habilitadas por el creador.</p>' },
  { campaign: 'signin_ladder', title: 'Escalera de 7 días', content: '<p><strong>Mecánica:</strong> registra tu asistencia cada día; los premios crecen por día acumulado. <strong>Premio día 7:</strong> {{campaign.day7_cash_cents}} a tu saldo de compra. <strong>Límite:</strong> {{campaign.days}} días por ciclo; un día perdido reinicia la escalera.</p>' },
  { campaign: 'double_hours', title: 'Horas dobles', content: '<p><strong>Ventanas:</strong> los horarios publicados en la página del evento (por ejemplo 12:00–14:00). <strong>Premio:</strong> bono del {{campaign.double_rate_bps}} sobre el valor de la apertura, hasta {{campaign.max_cents}} por apertura. <strong>Límite:</strong> solo dentro de la ventana; el bono entra al saldo de compra.</p>' },
  { campaign: 'box_rain', title: 'Lluvia de cajas', content: '<p><strong>Cuándo:</strong> en los minutos publicados (:00 y :30 de cada hora). <strong>Premio:</strong> {{campaign.per_round}} cajas por ronda de valor {{campaign.value_cents}} para quienes cumplen la condición en pantalla. <strong>Límite:</strong> una por usuario y ronda.</p>' },
  { campaign: 'rolling_gold', title: 'Oro rodante x1.5', content: '<p><strong>Ventana:</strong> {{campaign.window_minutes}} minutos tras activarse. <strong>Premio:</strong> bono del {{campaign.boost_bps}} sobre las aperturas de la ventana, hasta {{campaign.max_bonus_cents}}. <strong>Límite:</strong> una activación por usuario y periodo; entra al saldo de compra.</p>' },
  { campaign: 'comeback_bomb', title: 'Caja de regreso', content: '<p><strong>Requisito:</strong> estar {{campaign.inactive_days}} días sin actividad. <strong>Premio:</strong> {{campaign.cash_cents}} a tu saldo de compra. <strong>Límite:</strong> una vez cada {{campaign.once_per_days}} días.</p>' },
  { campaign: 'first_cashout_boost', title: 'Primer retiro sin comisión + bono', content: '<p><strong>Requisito:</strong> solicitar tu primer retiro. <strong>Premio:</strong> comisión de retiro exenta y bono de {{campaign.bonus_cents}} a tu saldo de compra. <strong>Límite:</strong> una vez por cuenta; se acredita al aprobarse el retiro.</p>' },
  { campaign: 'pwa_install', title: 'Instala la app y recibe una caja', content: '<p><strong>Requisito:</strong> instalar la aplicación desde el botón del sitio. <strong>Premio:</strong> una apertura gratuita de valor {{campaign.reward_cents}}. <strong>Límite:</strong> una vez por dispositivo.</p>' },
];

/** 写库：按 type INSERT … ON CONFLICT DO NOTHING。返回 { inserted, skipped } */
function run(db) {
  const ins = db.prepare(`INSERT INTO agreement (type, title, content, sort, status, keyword) VALUES (?, ?, ?, ?, 1, ?) ON CONFLICT(type) DO NOTHING`);
  let inserted = 0, skipped = 0;
  const tx = db.transaction(() => {
    for (const d of DOCS) {
      const r = ins.run(d.type, d.title, d.content, d.sort, '');
      if (r.changes > 0) inserted++; else skipped++;
    }
    // N31 两个家族：faq.<类别>.<两位序号>（title=问题、content=答案 HTML、keyword=类别）与 campaign_rule.<活动键>
    for (const f of FAQ) {
      const r = ins.run(f.type, f.question, f.answer, 90, f.category);
      if (r.changes > 0) inserted++; else skipped++;
    }
    for (const c of CAMPAIGN_RULES) {
      const r = ins.run('campaign_rule.' + c.campaign, c.title, c.content, 95, '');
      if (r.changes > 0) inserted++; else skipped++;
    }
  });
  tx();
  return { inserted, skipped };
}

module.exports = { DOCS, FAQ, FAQ_TOPICS, CAMPAIGN_RULES, run };

if (require.main === module) {
  if (!process.env.MX_DB_PATH) {
    console.error('未指定 MX_DB_PATH：该种子必须显式指定目标库路径，不设默认值（拒绝运行）');
    process.exit(1);
  }
  const db = getDB();
  const r = run(db);
  console.log(`[seed-legal-docs] nuevos: ${r.inserted}, omitidos: ${r.skipped}`);
}
