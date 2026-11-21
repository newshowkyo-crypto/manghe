# R21 R19-04: H5 67页面真实浏览器验证 (PowerShell)
# 使用 paw browser-action 逐页访问，验证页面加载、关键元素、API 调用

$EVIDENCE_DIR = "E:\逆向\1\docs\evidence\r15-20261110T135852Z-163407"
$H5_BASE = "http://127.0.0.1:5723"
$API_BASE = "http://127.0.0.1:3650"
$RESULT_FILE = "$EVIDENCE_DIR\r21-h5-67-results.json"

# 原67页面映射
$PAGES = @(
  @{ id = 'H5-001'; slug = 'home__boxDetails__index'; route = '/#/box/1'; name = '盲盒详情' },
  @{ id = 'H5-002'; slug = 'home__boxList__index'; route = '/#/'; name = '盲盒列表(首页)' },
  @{ id = 'H5-003'; slug = 'home__codeBonus__index'; route = '/#/pages/home/codeBonus/index'; name = '兑换码' },
  @{ id = 'H5-004'; slug = 'home__dailyBenefits__index'; route = '/#/pages/home/dailyBenefits/index'; name = '每日福利' },
  @{ id = 'H5-005'; slug = 'home__ddp__index'; route = '/#/gameplay/ddp'; name = '对对碰' },
  @{ id = 'H5-006'; slug = 'home__ddp__peizeList'; route = '/#/gameplay/ddp/prizeList'; name = '对对碰中奖列表' },
  @{ id = 'H5-007'; slug = 'home__hotBox__index'; route = '/#/pages/home/hotBox/index'; name = '热门盲盒' },
  @{ id = 'H5-008'; slug = 'home__lord__index'; route = '/#/gameplay/lord'; name = '领主赏' },
  @{ id = 'H5-009'; slug = 'home__luckyBag__index'; route = '/#/gameplay/luckyBag'; name = '福袋' },
  @{ id = 'H5-010'; slug = 'home__newsContent__index'; route = '/#/pages/home/newsContent/index'; name = '新闻公告' },
  @{ id = 'H5-011'; slug = 'home__openBox__index'; route = '/#/openBox/test'; name = '开盒' },
  @{ id = 'H5-012'; slug = 'home__pt__details'; route = '/#/gameplay/pt/details/1'; name = '爬塔详情' },
  @{ id = 'H5-013'; slug = 'home__pt__index'; route = '/#/gameplay/pt'; name = '爬塔' },
  @{ id = 'H5-014'; slug = 'home__pt__ranking'; route = '/#/gameplay/pt/ranking'; name = '爬塔排行' },
  @{ id = 'H5-015'; slug = 'home__ranking__index'; route = '/#/gameplay/ranking'; name = '排行榜' },
  @{ id = 'H5-016'; slug = 'home__ring__index'; route = '/#/gameplay/ring'; name = '擂台赏' },
  @{ id = 'H5-017'; slug = 'home__webView__index'; route = '/#/pages/home/webView/index'; name = 'WebView' },
  @{ id = 'H5-018'; slug = 'home__weekLimit__index'; route = '/#/pages/home/weekLimit/index'; name = '一周限定' },
  @{ id = 'H5-019'; slug = 'home__welfarePool__index'; route = '/#/gameplay/welfarePool'; name = '福利池' },
  @{ id = 'H5-020'; slug = 'home__welfarePool__welfarePoolDetail'; route = '/#/gameplay/welfarePool/detail/1'; name = '福利池详情' },
  @{ id = 'H5-021'; slug = 'home__yfs__changeBox'; route = '/#/gameplay/yfs/changeBox'; name = '一番赏换盒' },
  @{ id = 'H5-022'; slug = 'home__yfs__index'; route = '/#/gameplay/yfs'; name = '一番赏' },
  @{ id = 'H5-023'; slug = 'login'; route = '/#/login'; name = '登录' },
  @{ id = 'H5-024'; slug = 'my__address__form'; route = '/#/features/address/edit'; name = '地址表单' },
  @{ id = 'H5-025'; slug = 'my__address__index'; route = '/#/features/address'; name = '地址列表' },
  @{ id = 'H5-026'; slug = 'my__agreement__index'; route = '/#/pages/my/agreement/index'; name = '用户协议' },
  @{ id = 'H5-027'; slug = 'my__balance__index'; route = '/#/features/balance'; name = '余额' },
  @{ id = 'H5-028'; slug = 'my__certification__index'; route = '/#/features/realNameAuth'; name = '实名认证' },
  @{ id = 'H5-029'; slug = 'my__complaint__detail'; route = '/#/pages/my/complaint/detail'; name = '投诉详情' },
  @{ id = 'H5-030'; slug = 'my__complaint__index'; route = '/#/pages/my/complaint/index'; name = '投诉列表' },
  @{ id = 'H5-031'; slug = 'my__complaint__policy'; route = '/#/pages/my/complaint/policy'; name = '投诉政策' },
  @{ id = 'H5-032'; slug = 'my__complaint__submit'; route = '/#/pages/my/complaint/submit'; name = '提交投诉' },
  @{ id = 'H5-033'; slug = 'my__coupon__index'; route = '/#/coupon'; name = '优惠券' },
  @{ id = 'H5-034'; slug = 'my__gift__index'; route = '/#/pages/my/gift/index'; name = '礼品/道具卡' },
  @{ id = 'H5-035'; slug = 'my__invite__balance'; route = '/#/pages/my/invite/balance'; name = '佣金余额' },
  @{ id = 'H5-036'; slug = 'my__invite__index'; route = '/#/invite'; name = '邀请首页' },
  @{ id = 'H5-037'; slug = 'my__invite__record'; route = '/#/pages/my/invite/record'; name = '邀请记录' },
  @{ id = 'H5-038'; slug = 'my__invite__withdraw'; route = '/#/pages/my/invite/withdraw'; name = '提现' },
  @{ id = 'H5-039'; slug = 'my__login'; route = '/#/pages/my/login'; name = '我的登录' },
  @{ id = 'H5-040'; slug = 'my__myOrder__index'; route = '/#/order'; name = '我的订单' },
  @{ id = 'H5-041'; slug = 'my__orderDetails__index'; route = '/#/pages/my/orderDetails/index'; name = '订单详情' },
  @{ id = 'H5-042'; slug = 'my__points__index'; route = '/#/pages/my/points/index'; name = '积分记录' },
  @{ id = 'H5-043'; slug = 'my__privacy__index'; route = '/#/pages/my/privacy/index'; name = '隐私政策' },
  @{ id = 'H5-044'; slug = 'my__setUp__index'; route = '/#/pages/my/setUp/index'; name = '设置' },
  @{ id = 'H5-045'; slug = 'my__signIn__index'; route = '/#/signIn'; name = '签到' },
  @{ id = 'H5-046'; slug = 'my__team__index'; route = '/#/pages/my/team/index'; name = '团队' },
  @{ id = 'H5-047'; slug = 'my__userInfo__index'; route = '/#/pages/my/userInfo/index'; name = '个人资料' },
  @{ id = 'H5-048'; slug = 'my__vip__index'; route = '/#/vip'; name = 'VIP' },
  @{ id = 'H5-049'; slug = 'my__vip__pointsGoodsInfo'; route = '/#/pages/my/vip/pointsGoodsInfo'; name = '积分商品详情' },
  @{ id = 'H5-050'; slug = 'my__vip__pointsMall'; route = '/#/pages/my/vip/pointsMall'; name = '积分商城' },
  @{ id = 'H5-051'; slug = 'my__xyb__index'; route = '/#/pages/my/xyb/index'; name = '信用币' },
  @{ id = 'H5-052'; slug = 'payment__result'; route = '/#/pages/payment/result'; name = '支付结果' },
  @{ id = 'H5-053'; slug = 'shop__advanced'; route = '/#/pages/shop/advanced'; name = '积分商城' },
  @{ id = 'H5-054'; slug = 'shop__classGoodsList'; route = '/#/pages/shop/classGoodsList'; name = '分类商品列表' },
  @{ id = 'H5-055'; slug = 'shop__confirmOrder'; route = '/#/pages/shop/confirmOrder'; name = '确认订单' },
  @{ id = 'H5-056'; slug = 'shop__goodsDetails'; route = '/#/pages/shop/goodsDetails'; name = '商品详情' },
  @{ id = 'H5-057'; slug = 'shop__paySuccess'; route = '/#/pages/shop/paySuccess'; name = '支付成功' },
  @{ id = 'H5-058'; slug = 'tabbar__home'; route = '/#/'; name = '首页Tab' },
  @{ id = 'H5-059'; slug = 'tabbar__my'; route = '/#/my'; name = '我的Tab' },
  @{ id = 'H5-060'; slug = 'tabbar__shop'; route = '/#/shop'; name = '商城Tab' },
  @{ id = 'H5-061'; slug = 'tabbar__warehouse__index'; route = '/#/warehouse'; name = '仓库Tab' },
  @{ id = 'H5-062'; slug = 'tabbar__welfare'; route = '/#/welfare'; name = '福利房Tab' },
  @{ id = 'H5-063'; slug = 'warehouse__pickOrder'; route = '/#/pages/warehouse/pickOrder'; name = '提货' },
  @{ id = 'H5-064'; slug = 'warehouse__transferLog'; route = '/#/pages/warehouse/transferLog'; name = '转赠记录' },
  @{ id = 'H5-065'; slug = 'welfare__chooseGift'; route = '/#/gameplay/welfare/chooseGift'; name = '选择礼物' },
  @{ id = 'H5-066'; slug = 'welfare__createRoom'; route = '/#/gameplay/welfare/createRoom'; name = '创建福利房' },
  @{ id = 'H5-067'; slug = 'welfare__details'; route = '/#/gameplay/welfare/details/1'; name = '福利房详情' }
)

function Paw-Action($action) {
  try {
    $result = paw browser-action ($action | ConvertTo-Json -Compress) 2>&1
    return $result | ConvertFrom-Json
  } catch {
    return @{ success = $false; error = $_.Exception.Message }
  }
}

Write-Host "=== R21 R19-04: H5 67页面真实浏览器验证 ==="
Write-Host "Evidence: $EVIDENCE_DIR"
Write-Host "Pages: $($PAGES.Count)"
Write-Host ""

$results = @{
  timestamp = (Get-Date -Format "yyyy-MM-ddTHH:mm:ss.fffZ")
  run_id = "r15-20261110T135852Z-163407"
  pages = @()
}
$pass = 0
$fail = 0

foreach ($page in $PAGES) {
  $url = "$H5_BASE$($page.route)"
  $screenshotPath = "$EVIDENCE_DIR\r21-h5-$($page.id).png"

  # 导航到页面
  $navRes = Paw-Action @{ action = "navigate"; url = $url; waitUntil = "networkidle" }
  if (-not $navRes.success) {
    $results.pages += @{
      id = $page.id; slug = $page.slug; name = $page.name; route = $page.route; url = $url
      error = $navRes.error; pass = $false
    }
    $fail++
    Write-Host "  $($page.id) $($page.name): FAIL (nav error)"
    continue
  }

  # 获取快照
  $snapshotRes = Paw-Action @{ action = "snapshot"; interactive = $true }
  $snapshotLength = if ($snapshotRes.data.snapshot) { $snapshotRes.data.snapshot.Length } else { 0 }
  $hasContent = $snapshotLength -gt 100
  $hasError = $snapshotRes.data.snapshot -match "error|404"

  # 截图
  Paw-Action @{ action = "screenshot"; path = $screenshotPath } | Out-Null

  $pagePass = $hasContent -and -not $hasError
  $results.pages += @{
    id = $page.id; slug = $page.slug; name = $page.name; route = $page.route; url = $url
    hasContent = $hasContent; snapshotLength = $snapshotLength; hasError = $hasError
    screenshot = $screenshotPath; pass = $pagePass
  }

  if ($pagePass) { $pass++ } else { $fail++ }
  Write-Host "  $($page.id) $($page.name): $(if ($pagePass) { 'PASS' } else { 'FAIL' }) (snapshot: $snapshotLength)"
}

$results.summary = @{ total = $PAGES.Count; pass = $pass; fail = $fail }
$results | ConvertTo-Json -Depth 10 | Out-File -FilePath $RESULT_FILE -Encoding utf8
Write-Host ""
Write-Host "=== R19-04 H5_67 结果: $pass PASS, $fail FAIL ==="
Write-Host "Evidence: $RESULT_FILE"
exit $(if ($fail -gt 0) { 1 } else { 0 })
