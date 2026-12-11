// Vant 按需注册（上线前体积优化）。此前是 app.use(Vant) 全量注册：组件库全部组件都进打包产物，
// 构建产物里组件库脚本 80.6 KB（gzip），而全部模板里实际只用到下面这 32 个组件。这里逐个注册，没用到的组件不进包。
// 样式仍是全量引入（main.js 的 vant/lib/index.css）：闸门 h5-contrast-tokens C1 以它在 main.js 里的位置作为主题样式的排序基准，
// 改成按组件引样式会让该闸门失去判定基准，需连同闸门一起调整，这里不动。
// 函数式 API（showToast / showDialog / showConfirmDialog / closeToast 等）在各页面里直接 import，不需要注册。
// 模板里新用到、但这里没登记的 van-* 标签，运行时控制台会报「Failed to resolve component」——届时在本文件补登记。
import {
  Button,
  Cell,
  CellGroup,
  Checkbox,
  Collapse,
  CollapseItem,
  Dialog,
  Empty,
  Field,
  Form,
  Icon,
  Image,
  Loading,
  NavBar,
  NoticeBar,
  Picker,
  Popup,
  PullRefresh,
  Progress,
  Radio,
  RadioGroup,
  Search,
  Skeleton,
  Swipe,
  SwipeItem,
  Switch,
  Tab,
  Tabbar,
  TabbarItem,
  Tabs,
  Tag,
  Uploader,
} from 'vant'

const components = [
  Button, Cell, CellGroup, Checkbox, Collapse, CollapseItem, Dialog, Empty, Field, Form, Icon, Image, Loading,
  NavBar, NoticeBar, Picker, Popup, PullRefresh, Progress, Radio, RadioGroup, Search, Skeleton, Swipe, SwipeItem,
  Switch, Tab, Tabbar, TabbarItem, Tabs, Tag, Uploader,
]

export function installVant(app) {
  for (const c of components) app.use(c)
}
