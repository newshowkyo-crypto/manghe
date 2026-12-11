// MX 本地素材映射（public/assets/mx）：接口 cover 为空时的前端兜底，不改任何接口契约。
// · boxCover(id)：盒子专属封面 /assets/mx/box/{id}.svg —— 纯静态映射，同步返回（C13）
// · goodsThumb(id)：商品缩略图 /assets/mx/goods-thumb/{id}.webp —— 由原图（100KB–1.2MB，最大边 3024px）
//   生成，最长边 480px、WebP，500 张共 6.9MB。商城卡片、盒子详情奖品行、商品详情头图在用
//  （那几个组件不 import 本模块：既有闸门测试按固定依赖表装载它们，所以直接写了同一个路径）。

/** 盒子专属封面：接口 cover 为空时按盒 id 静态映射（C13：不改 /api/fair/list） */
export function boxCover(id) {
  return `/assets/mx/box/${id}.svg`
}

/** 商品缩略图：按奖品 id 静态映射（没有封面图的奖品用） */
export function goodsThumb(id) {
  return `/assets/mx/goods-thumb/${id}.webp`
}
