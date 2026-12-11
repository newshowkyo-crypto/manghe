// echarts 按需入口：由 vite.config.js 里的别名把包名 'echarts' 指到本文件。
// 全量包会把所有图表类型和组件都打进产物（仪表盘分包约 1.03 MB），而后台只有仪表盘用到 echarts，
// 实际用到的能力在下面逐项注册。以后新增图表类型或组件（dataZoom、dataset、title 等）时，要同步加进这个列表，否则不会渲染。
import * as echarts from 'echarts/core'
import { LineChart, PieChart } from 'echarts/charts'
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'

echarts.use([LineChart, PieChart, GridComponent, LegendComponent, TooltipComponent, CanvasRenderer])

export * from 'echarts/core'
export default echarts
