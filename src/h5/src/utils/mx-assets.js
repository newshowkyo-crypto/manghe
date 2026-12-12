// 本地素材只用于展示，接口提供的封面优先。
export function boxCover(id) {
  const extension = id >= 8001 && id <= 8012 ? 'webp' : 'svg'
  return `/assets/mx/box/${id}.${extension}`
}

// 奖池行 ID 与橱窗商品 ID 不是同一套编号，旧缩略图也不能按编号确认商品。
// 只给能识别的名称配品类示意图，不猜测商品型号、金额或价值。
const illustrations = [
  [/^Saldo SPEI/i, 'cash'],
  [/^Tarjeta (Cine|Netflix)/i, 'cinema'],
  [/^Tarjeta Spotify/i, 'music'],
  [/^Tarjeta (PlayStation|Steam|Xbox|Nintendo)/i, 'gaming-card'],
  [/^Tarjeta /i, 'card'],
  [/^Apple Watch/i, 'watch'],
  [/^Bicicleta/i, 'bike'],
  [/^Jersey/i, 'jersey'],
  [/^(Boletos|Experiencia|Museo|Tour)/i, 'ticket'],
  [/^Balón/i, 'ball'],
  [/^Gorra/i, 'cap'],
  [/^Rebozo/i, 'shawl'],
  [/^Charro hat/i, 'hat'],
  [/^Alebrije/i, 'alebrije'],
  [/^Chamarra/i, 'jacket'],
  [/^Boxer/i, 'shorts'],
  [/^Bufanda/i, 'scarf'],
  [/^(Viaje|Fin de semana)/i, 'travel'],
  [/^Moto /i, 'moto'],
  [/^(Cocina|Boiler|Estufa|Refrigerador|Microondas|Juego de comedor|Ventilador)/i, 'home'],
  [/^(iPhone|Samsung Galaxy)/i, 'phone'],
  [/^MacBook/i, 'laptop'],
  [/^AirPods/i, 'earbuds'],
  [/^(Nintendo|Xbox|PS5)/i, 'game'],
  [/^iPad/i, 'tablet'],
  [/^Lavadora/i, 'laundry'],
  [/^Sala /i, 'sofa'],
  [/^Colchón/i, 'bed'],
  [/^Pantalla/i, 'tv'],
  [/^Talavera/i, 'craft'],
]

export function prizeIllustration(name) {
  const match = illustrations.find(([pattern]) => pattern.test(name))
  return match ? `/assets/mx/cat/${match[1]}.webp` : '/assets/mx/placeholder.svg'
}
