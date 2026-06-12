你是一个资深微信小程序 + 云函数全栈工程师。请读取当前最新代码，在现有“我要报名”页面基础上改造报名流程。

重要：
不要新建页面。
不要重构整个联赛系统。
不要改联盟页入口。
就在当前页面 pages/league/signup/signup 的基础上改。
顶部联赛信息卡片保持不动。
下面原来 5 个表单卡片要融合成新的“部落单选 + 账号多选 + 分页表单”流程。

==================================================
一、请先阅读这些文件
==================================================

请完整阅读：

- pages/league/signup/signup.js
- pages/league/signup/signup.wxml
- pages/league/signup/signup.wxss
- cloudfunctions/signupService/index.js
- cloudfunctions/leagueService/index.js
- utils/cache/domains/league.js
- utils/cache/domains/binding.js
- utils/cache/domains/coc.js

当前已知情况：

1. pages/league/signup/signup.js 现在是单账号报名。
   data 中只有一个 playerTag、playerInfo、leaguePreference、note 等字段。

2. 当前页面顶部已有联赛信息卡片 signup-event-card。
   这个顶部卡片不要动。

3. 当前 step === 2 时，下面有几张卡片：
   - 账号信息
   - 出战王等级
   - 匹配值
   - 参加联赛
   - 备注
   - 提交按钮

4. 当前“参加联赛”是固定档位：
   泰坦三 / 冠军一 / 大师一 / 大师一（混币）/ 听安排

5. 现在要改成：
   先选报名部落，再选账号。
   部落是单选。
   账号是多选。
   一个账号只能报名一个部落。
   一个部落报名完成后，可以继续报名另一个部落。
   继续报名不新开页面，在当前页面内“翻页式表单”继续。
   用户可以回到之前报名的表单修改。
   如果某个账号已经选择了某个部落报名，就不能在新的部落表单里再次选择。

6. signupService.submitSignup 当前后端按 eventId + playerTag 去重。
   所以一个账号在一个 event 下只有一条报名记录。
   这可以支撑“一账号只能报名一个部落”。

==================================================
二、产品目标
==================================================

把当前页面改成“一个页面内的多部落多账号报名流程”。

流程：

1. 进入我要报名页面。
2. 顶部显示联赛活动信息卡片，不动。
3. 下方显示当前报名表单页。
4. 每个报名表单页代表一个“报名部落”。
5. 在一个表单页中：
   - 先选择一个联赛部落，单选。
   - 再选择多个自己的已绑定账号，多选。
   - 填写这些账号共用的报名信息。
   - 可展开单个账号做细节修改。
   - 点击提交后，为选中的每个账号分别提交一条报名。
6. 提交成功后：
   - 当前表单页显示已完成。
   - 用户可以点击“继续报名其他部落”。
   - 页面内新增下一张表单页。
   - 用户选择新的部落，再选择剩余未报名账号。
7. 用户可以在页面内切换不同报名表单页，回到之前的表单修改。
8. 已经在某个表单页报名过的账号，在其他表单页中显示为“已报名 XX部落”，不可再勾选。
9. 已经被其他表单页选择但未提交的账号，也不能在当前表单重复选择，避免同一个账号同时出现在两个部落表单里。

==================================================
三、数据结构设计
==================================================

请重构 signup.js 的 data，但不要破坏原有事件加载逻辑。

保留：
- event
- loadingEvent
- eventError
- joinCodeInput
- groupName
- groupId
- boundPlayers
- loadingBoundPlayers

新增：

data: {
  signupPages: [],
  currentSignupPageIndex: 0,
  submittedSignups: [],
  loadingMySignups: false,
  submittingPage: false
}

每个 signupPage 结构：

{
  id: 'local_xxx',
  status: 'editing' | 'submitted',
  selectedClanTag: '',
  selectedClanName: '',
  selectedClan: null,

  selectedPlayerTags: [],

  // 共用字段
  darkElixirMatchValue: '',
  note: '',
  apiToken: '',

  // 每个账号的独立资料
  playerForms: {
    '#PLAYER1': {
      playerTag,
      playerName,
      townHallLevel,
      currentClanTag,
      currentClanName,
      playerInfo,
      heroesForWar,
      heroTotalLevel,
      availableHeroTotalLevel,
      loadingPlayer,
      loaded,
      error
    }
  },

  submitResults: []
}

submittedSignups 用来保存当前 event 下用户已有报名：

[
  {
    playerTag,
    playerName,
    preferredClanTag,
    preferredClanName,
    targetSignupClanTag,
    targetSignupClanName,
    ...
  }
]

注意：
- 原来的 leaguePreference / leaguePreferenceText 可以废弃或兼容保留。
- 新逻辑里要保存具体报名部落。
- 一个账号只能报名一个部落，所以同一个 playerTag 只能存在于一个 signupPage 或 submittedSignups 中。

==================================================
四、联赛部落来源
==================================================

部落选择来自 event.clans。

当前 onEventLoaded 里已经根据 evt.clans 生成 displayClans 和 preferredClanOptions。
请改造成真正的报名部落列表：

signupClanOptions = (evt.clans || []).map(c => ({
  clanTag: c.clanTag,
  clanName: c.clanName || c.clanTag,
  clanLevel: c.clanLevel || 0,
  badgeUrl: c.badgeUrl || (c.badgeUrls && (c.badgeUrls.small || c.badgeUrls.medium)) || '',
  warLeagueName: c.warLeagueName || '',
  warLeagueNameText: formatWarLeagueName(c.warLeagueName || ''),
  members: c.members || 0
}));

如果 event.clans 为空：
- 页面提示“首领还没有配置联赛部落，请联系首领设置后再报名”
- 不允许提交。

不要再使用固定 LEAGUE_PREF_OPTIONS 作为主逻辑。
可以保留代码兼容旧数据，但 UI 不再展示泰坦三/冠军一/大师一这些固定档位。

==================================================
五、读取已有报名
==================================================

进入页面后，除了 loadOpenEvent 和 loadBoundPlayers，还需要加载当前用户已提交的报名：

调用 signupService.getMySignups：

wx.cloud.callFunction({
  name: 'signupService',
  data: {
    action: 'getMySignups',
    eventId: this.data.event._id,
    groupId: this.data.groupId
  }
})

加载后：
- 保存到 submittedSignups。
- 根据已有报名生成 signupPages，方便用户回到之前报名表单修改。
- 如果已有报名中有 preferredClanTag / preferredClanName，则按部落分组。
- 如果已有报名没有 preferredClanTag，但有 preferredClanName，也尽量展示。
- 同一个部落下的多个账号合并到一个 signupPage。

示例：
已有报名：
A账号 -> 主部落
B账号 -> 主部落
C账号 -> 二部落

生成：
signupPages[0] = 主部落，selectedPlayerTags=[A,B]
signupPages[1] = 二部落，selectedPlayerTags=[C]

如果没有已有报名：
创建一个空白 signupPage。

==================================================
六、账号选择规则
==================================================

账号选择区域展示 boundPlayers。

每个账号卡片显示：
- 玩家名称
- 标签
- TH
- 当前部落
- 是否已验证
- 状态标签

账号状态分三类：

1. 当前表单已选择
   - 可取消选择
   - 样式 active

2. 已在其他表单选择或已提交到其他部落
   - disabled
   - 显示“已报名：部落名”
   - 不允许点击

3. 可选择
   - 点击后加入当前表单 selectedPlayerTags

判断函数：

getPlayerLockedInfo(playerTag, currentPageId) {
  // 如果在 submittedSignups 中，并且不是当前 page 对应的部落，则锁定
  // 如果在其他 signupPage.selectedPlayerTags 中，则锁定
  // 返回 { locked: true, text: '已报名：xxx' } 或 { locked:false }
}

点击账号：
togglePlayerForCurrentPage(e)

规则：
- locked 则 toast：该账号已报名其他部落
- 未锁定则切换 selected
- 选中账号后，如果 playerForms[tag] 不存在，自动拉取玩家详情 cocDomain.getPlayerFull(tag)
- 取消账号时，从 selectedPlayerTags 移除，但保留 playerForms 缓存，用户重新选中时不重复拉

==================================================
七、表单翻页设计
==================================================

不新开页面，在当前页面内切换。

页面顶部赛事卡片下方新增：

1. 报名进度条 / 页签：
   - 第1组 主部落
   - 第2组 二部落
   - + 新增

2. 当前页标题：
   “报名第 1 组”
   如果已选择部落，显示“报名：主部落”

3. 表单底部按钮：
   - 上一个
   - 下一个
   - 继续报名其他部落
   - 提交当前报名
   - 保存修改

函数：
- addSignupPage()
- switchSignupPage(e)
- prevSignupPage()
- nextSignupPage()
- removeEmptySignupPage()
- resetCurrentSignupPage()

逻辑：
- 如果当前页面未选择部落/账号，点击“继续报名其他部落”时提示先完成当前表单，或者允许创建但要明显显示未完成。
- 如果所有账号都已经报名，隐藏“继续报名其他部落”，显示“所有账号已报名”。
- 回到旧表单时可以修改备注、匹配值、英雄出战状态，然后重新提交，后端会更新原记录。

==================================================
八、UI 布局要求
==================================================

顶部赛事卡片保持不动。

下面原来的 5 个卡片要融合到新的表单中，不要再像现在一样散成很多重复卡片。

新的结构建议：

1. 表单导航卡片 form-tabs-card
   - 展示多个报名页小 tab
   - 每个 tab 显示 部落名 / 未选择
   - 已提交显示绿色勾
   - 当前 tab 高亮
   - 右侧或底部有“+继续报名”

2. 当前报名部落卡片 clan-select-card
   - 标题：选择报名部落
   - 单选列表
   - 每个部落卡片显示：
     - 图标
     - 部落名
     - 标签
     - Lv
     - 联赛段位
   - 当前选中高亮
   - 如果该部落已经被当前用户其他表单使用，可以允许继续编辑同一表单，但不要重复新增相同部落表单。

3. 账号多选卡片 account-multi-card
   - 标题：选择报名账号
   - 副标题：一个账号只能报名一个部落
   - 多选账号列表
   - 已选数量
   - 禁用已报名其他部落的账号
   - 支持一键选择可用账号，可选

4. 账号资料折叠卡片 account-detail-card
   - 按当前表单 selectedPlayerTags 展示
   - 每个账号一个小折叠项
   - 默认只显示名称、标签、TH、英雄可出战总级、匹配值
   - 点开后显示：
     - 出战王等级
     - 英雄是否可出战
     - 匹配值输入
   - 如果你觉得共用匹配值不合适，请改为每个账号独立 darkElixirMatchValue。
   - 推荐每个账号独立匹配值，因为不同账号匹配值不同。

5. 备注和提交卡片 submit-card
   - 备注 textarea，作用于当前表单/当前报名部落
   - 提交当前部落报名按钮
   - 继续报名其他部落按钮
   - 返回上一组/下一组按钮

注意：
- 顶部赛事卡片不动。
- 页面卡片数量可以仍然是 5 左右，但内容要围绕“当前表单页”组织。
- 不要再显示固定“参加联赛”档位卡片。
- 设计要简洁，适配手机小屏。
- 卡片间距、圆角、阴影和现有风格保持一致。

==================================================
九、提交逻辑
==================================================

提交当前表单：

submitCurrentSignupPage()

校验：
1. 必须有 event。
2. 必须选择报名部落。
3. 必须选择至少一个账号。
4. 每个账号必须加载玩家资料。
5. 每个账号必须填写匹配值，如果保留匹配值必填。
6. 被锁定到其他部落的账号不能提交。
7. event.status 必须 open。

提交时：
- 对当前 selectedPlayerTags 循环调用 signupService.submitSignup。
- 每个账号单独提交。
- 提交参数需要传具体报名部落：

data = {
  action: 'submitSignup',
  eventId,
  playerTag,
  manualPlayerName,
  manualTownHallLevel,
  manualHeroesForWar,
  darkElixirMatchValue,
  preferredClanTag: selectedClan.clanTag,
  preferredClanName: selectedClan.clanName,
  preferredWarLeagueName: selectedClan.warLeagueName || '',
  note,
  signupClanTag: selectedClan.clanTag,
  signupClanName: selectedClan.clanName
}

为了兼容旧名单页，preferredClanTag / preferredClanName 必须保存为选择的联赛部落。
不要再把 preferredClanName 保存为 leaguePreferenceText。

如果部分账号提交失败：
- 不要整页失败。
- 展示每个账号的结果。
- 成功的账号标记 submitted。
- 失败的账号显示错误原因，可重新提交。

提交完成：
- leagueDomain.invalidateSignupChanged(eventId)
- 重新调用 getMySignups 刷新 submittedSignups
- 当前 signupPage.status = submitted
- submitResults 保存每个账号结果

==================================================
十、后端 signupService 修改要求
==================================================

文件：
cloudfunctions/signupService/index.js

当前 submitSignup 中有这些问题：
- preferredClanTag / preferredClanName 现在被注释为“旧逻辑兼容，preferredClanName 现在保存 leaguePreferenceText”
- record.preferredClanName 当前优先保存 leaguePreferenceText
- 返回 preferredClanName 也优先返回 leaguePreferenceText

请修改为支持新部落报名逻辑。

1. 入参新增兼容字段：
- signupClanTag
- signupClanName

2. 校验：
如果 preferredClanTag 或 signupClanTag 存在，必须属于 evt.clanTags。
也就是：
const chosenClanTag = normalizeTag(signupClanTag || preferredClanTag || '');
if (chosenClanTag && evt.clanTags.length > 0 && !evt.clanTags.map(normalizeTag).includes(chosenClanTag)) {
  return { ok:false, message:'选择的报名部落不属于本次联赛' };
}

3. 找到 chosenClan：
const chosenClan = targetClans.find(c => normalizeTag(c.clanTag) === chosenClanTag);

4. record 中保存：
preferredClanTag: chosenClanTag,
preferredClanName: signupClanName || preferredClanName || chosenClan.clanName || '',
preferredWarLeagueName: preferredWarLeagueName || chosenClan.warLeagueName || '',
signupClanTag: chosenClanTag,
signupClanName: signupClanName || chosenClan.clanName || ''

5. leaguePreference / leaguePreferenceText 可以保留，但不要覆盖 preferredClanName。
也就是不要再：
preferredClanName: leaguePreferenceText || preferredClanName || '听安排'

改为：
preferredClanName: chosenClanName || preferredClanName || leaguePreferenceText || '听安排'

6. 返回值也改：
preferredClanName: record.preferredClanName,
preferredClanTag: record.preferredClanTag,
signupClanTag: record.signupClanTag,
signupClanName: record.signupClanName

7. 去重逻辑保持 eventId + playerTag。
这样一个账号再次报名新部落时，会更新同一条记录，达到“一个账号只能报名一个部落”。
前端还要阻止用户重复选，但后端也要保证最终只有一条。

8. getMySignups 返回 records 不用改，但要确保包含新增字段。

==================================================
十一、旧数据兼容
==================================================

已有旧报名可能只有：
- leaguePreference
- leaguePreferenceText
- preferredClanName
没有 preferredClanTag。

兼容规则：
- 如果 record.signupClanTag 有值，用 signupClanTag。
- 否则用 preferredClanTag。
- 否则用 preferredClanName 作为显示，但不能用来严格锁定部落。
- 对旧数据，前端仍然要显示“已报名：preferredClanName”。

新提交的数据必须有 signupClanTag / preferredClanTag。

==================================================
十二、函数建议
==================================================

signup.js 可新增这些方法：

createEmptySignupPage()
buildSignupClanOptions(event)
loadMySignups(options)
buildSignupPagesFromRecords(records)
getCurrentSignupPage()
setCurrentSignupPagePatch(patch)
switchSignupPage(e)
addSignupPage()
selectClanForCurrentPage(e)
togglePlayerForCurrentPage(e)
isPlayerLocked(playerTag, currentPageId)
getPlayerLockedText(playerTag, currentPageId)
loadPlayerFormForPage(pageId, playerTag, options)
toggleHeroAvailableForPlayer(e)
onHeroLevelInputForPlayer(e)
onPlayerMatchValueInput(e)
onPageNoteInput(e)
submitCurrentSignupPage()
doSubmitOnePlayer(page, playerTag)
continueSignup()
goPrevSignupPage()
goNextSignupPage()

注意小程序 setData 更新嵌套结构时要用动态 path：
const path = `signupPages[${pageIndex}].playerForms.${safeTag}.heroesForWar[${heroIndex}].level`

如果 playerTag 中有 # 不适合作为对象路径 key，可以用 normalized key：
playerFormKey = playerTag.replace('#', 'TAG_')
同时保存 playerTag 原值。

==================================================
十三、缓存处理
==================================================

1. 加载已绑定账号：
继续使用 bindingDomain.getPlayers。

2. 加载玩家详情：
继续使用 cocDomain.getPlayerFull。

3. 提交成功后：
leagueDomain.invalidateSignupChanged(eventId)

4. 提交成功后重新加载：
signupService.getMySignups

5. 下拉刷新：
- forceRefresh event
- forceRefresh boundPlayers
- forceRefresh mySignups
- 已选账号 playerForms 可以按需 forceRefresh

==================================================
十四、样式要求
==================================================

在 pages/league/signup/signup.wxss 中新增样式，保持当前 COC 柔和卡片风格。

新增类名建议：

.signup-flow-card
.signup-page-tabs
.signup-page-tab
.signup-page-tab.active
.signup-page-tab.submitted
.signup-page-add

.clan-select-card
.signup-clan-list
.signup-clan-item
.signup-clan-item.active
.signup-clan-badge
.signup-clan-main
.signup-clan-name
.signup-clan-tag
.signup-clan-meta
.signup-clan-check

.account-multi-card
.account-select-list
.account-select-item
.account-select-item.active
.account-select-item.disabled
.account-select-main
.account-select-name
.account-select-tag
.account-select-meta
.account-select-status
.account-check

.player-form-list
.player-form-item
.player-form-header
.player-form-summary
.player-form-body
.player-form-toggle
.player-match-input
.hero-compact-list
.hero-compact-item

.signup-submit-card
.signup-action-row
.signup-secondary-btn
.signup-primary-btn
.signup-result-list
.signup-result-item
.signup-result-item.success
.signup-result-item.error

视觉要求：
- 部落单选卡片要清晰显示图标、名称、标签、段位。
- 账号多选卡片要明显区分：已选 / 可选 / 已报名其他部落不可选。
- 表单页 tab 要能看出当前第几组、是否已提交。
- 提交按钮固定在当前表单底部，不要悬浮。
- 不要让页面过长难操作，账号详情默认折叠。
- 适配 iPhone 小屏。

==================================================
十五、验收标准
==================================================

1. 从联盟页点击“我要报名”进入当前页面正常。
2. 顶部赛事信息卡片保持原样。
3. 页面下方出现新的报名流程：
   - 先选择报名部落
   - 再多选账号
   - 再填写账号资料/匹配值/备注
4. 部落选择为单选。
5. 账号选择为多选。
6. 一个账号在一个 event 下只能报名一个部落。
7. 已经报名 A 部落的账号，在 B 部落表单中不可选择。
8. 点击“继续报名其他部落”不会跳新页面，而是在当前页面新增/切换到下一张表单。
9. 可以回到上一张表单修改。
10. 已有报名记录能回填成多个表单页。
11. 提交一个部落时，会为该部落下选中的多个账号分别提交。
12. 部分账号提交失败时，成功账号保留成功状态，失败账号显示错误原因。
13. 后端 cwl_signups 中新提交记录保存：
    - preferredClanTag
    - preferredClanName
    - signupClanTag
    - signupClanName
14. 旧报名数据仍能显示。
15. 微信开发者工具无 JS/WXML/WXSS 错误。
16. 不要新建页面，不要改页面路径。
继续修改上一步的“我要报名”多账号多部落报名功能。请特别注意缓存和“再次进入就是修改信息”的逻辑。

目标：
1. 报名提交成功后，不能因为缓存导致页面继续显示旧状态。
2. 用户报名完成后，再次从联盟页/首页进入“我要报名”，应该自动读取已有报名记录，并进入“修改报名信息”状态。
3. 已报名账号不能再次被其他部落选择。
4. 已报名记录要按报名部落自动回填成多个表单页。
5. 修改后再次提交，应更新原报名记录，而不是新增重复记录。
6. 不要破坏现有 leagueDomain / bindingDomain / cocDomain 缓存体系。

==================================================
一、缓存影响分析
==================================================

当前报名页会用到这些数据：

1. open event
leagueDomain.getOpenEvent(groupId)

2. 已绑定账号
bindingDomain.getPlayers()

3. 玩家详情
cocDomain.getPlayerFull(playerTag)

4. 当前用户已有报名
signupService.getMySignups

上一步改造后，最容易出问题的是第 4 个：
如果 getMySignups 做了缓存，提交报名后必须失效。
如果没有缓存，也要保证每次进入报名页时重新读取最新报名记录。

请确保：
- 进入页面时必须读取 getMySignups。
- 提交成功后必须重新读取 getMySignups。
- 下拉刷新时必须 forceRefresh getMySignups。
- 不能只依赖本地 signupPages 状态。

==================================================
二、leagueDomain 增加或完善我的报名缓存
==================================================

文件：
utils/cache/domains/league.js

如果还没有，请新增：

getMySignups(eventId, groupId, options)
invalidateMySignups(eventId)
markMySignupsChanged(eventId)

缓存 key：
league:mySignups:${eventId}

TTL：
30 秒

但注意：
1. 页面 onLoad 可以 preferCache=true，先显示缓存，再后台刷新。
2. 页面 onShow 或从提交后回来，必须根据 dirty 判断是否 forceRefresh。
3. 提交成功后必须 invalidateMySignups(eventId)。
4. 下拉刷新必须 forceRefresh=true，preferCache=false。

接口内部调用：

wx.cloud.callFunction({
  name: 'signupService',
  data: {
    action: 'getMySignups',
    eventId,
    groupId
  }
})

返回 records。

==================================================
三、提交成功后的缓存失效
==================================================

文件：
pages/league/signup/signup.js

提交当前表单成功后必须执行：

leagueDomain.invalidateSignupChanged(eventId)
leagueDomain.invalidateMySignups(eventId)

如果 leagueDomain 没有 invalidateMySignups，就新增。

同时也要清：
- league signups cache
- league roster cache
- my signups cache
- my signup status cache，如果存在

建议封装为：

leagueDomain.invalidateAfterSignupSubmit(eventId)

内部执行：
- invalidateSignups(eventId)
- invalidateRoster(eventId)
- invalidateMySignup(eventId)
- invalidateMySignups(eventId)

然后提交成功后：

await this.loadMySignups({
  forceRefresh: true,
  preferCache: false
});

再根据最新 records 重建 signupPages。

不要只把当前页面状态改为 submitted。

==================================================
四、再次进入页面时必须变成修改信息
==================================================

当前页面进入逻辑应该改成：

onLoad:
1. loadOpenEvent / verifyAccess
2. loadBoundPlayers
3. event 加载完成后 loadMySignups
4. 如果 records.length > 0：
   - 根据 records 生成 signupPages
   - 页面进入“修改报名信息”模式
5. 如果 records.length === 0：
   - 创建一个空白 signupPage
   - 页面进入“首次报名”模式

新增 data：

hasExistingSignups: false,
signupMode: 'create' | 'edit'

当 getMySignups 返回已有 records：

this.setData({
  hasExistingSignups: true,
  signupMode: 'edit'
})

页面文案：
- 没有报名：提交报名
- 已有报名：保存修改
- 继续报名：继续报名其他部落

顶部或表单导航处显示：
“已报名，可修改信息”

==================================================
五、已有报名记录回填规则
==================================================

从 signupService.getMySignups 返回 records 后，执行：

buildSignupPagesFromRecords(records)

按报名部落分组。

报名部落识别优先级：

1. record.signupClanTag / record.signupClanName
2. record.preferredClanTag / record.preferredClanName
3. 如果没有 tag，但有 preferredClanName，则用 preferredClanName 作为显示名称
4. 如果都没有，则放到“未指定部落”表单

每个分组生成一个 signupPage：

{
  id,
  status: 'submitted',
  selectedClanTag,
  selectedClanName,
  selectedClan,
  selectedPlayerTags,
  note,
  playerForms,
  submitResults
}

playerForms 从 record 回填：

playerForms[formKey] = {
  playerTag: record.playerTag,
  playerName: record.playerName,
  townHallLevel: record.townHallLevel,
  currentClanTag: record.currentClanTag,
  currentClanName: record.currentClanName,
  playerInfo: {
    name: record.playerName,
    tag: record.playerTag,
    townHallLevel: record.townHallLevel
  },
  heroesForWar: record.heroesForWar || record.apiHeroesForWar || [],
  heroTotalLevel: record.heroTotalLevel || record.apiHeroTotalLevel || 0,
  availableHeroTotalLevel: record.availableHeroTotalLevel || record.heroTotalLevel || 0,
  darkElixirMatchValue: record.darkElixirMatchValue || '',
  loaded: true,
  fromRecord: true,
  signupRecordId: record._id
}

注意：
- 匹配值建议做成每个账号独立字段。
- 如果旧代码是 page 级 darkElixirMatchValue，也请迁移到 playerForms[tag].darkElixirMatchValue。
- 修改时以 playerForms 中的值提交。

==================================================
六、修改报名时的提交逻辑
==================================================

后端 signupService 现在按 eventId + playerTag 去重。
所以修改已有报名时，前端仍然调用 submitSignup 即可。

提交每个账号时：
- eventId 不变
- playerTag 不变
- selectedClanTag / selectedClanName 可变
- manualPlayerName / townHall / heroes / darkElixirMatchValue / note 可变

后端会查 existing：
eventId + playerTag

如果存在则 update。

请确保前端提交修改时不传 resetAssigned，除非用户明确要求重新分配。
不要因为用户改报名信息就清掉首领已分配的 assignedClanTag。

如果用户修改了报名部落，而首领已分配过：
- 前端可提示：
  “该账号可能已经被首领分配，修改报名部落不会自动改变最终分配，如需调整请联系首领。”
- 后端保持原有 assigned 字段不覆盖。

==================================================
七、账号锁定逻辑必须考虑已有报名
==================================================

一个账号只能报名一个部落。

判断是否可以在当前 page 选择账号：

function getPlayerLockedInfo(playerTag, currentPageId) {
  1. 查所有 signupPages。
  2. 如果这个 playerTag 已经在其他 page.selectedPlayerTags 中，返回 locked。
  3. 查 submittedSignups。
  4. 如果这个 playerTag 已有报名，且该报名对应的 pageId 不是 currentPageId，返回 locked。
  5. 如果该账号是在当前 page 的已有报名，可以选择和修改。
}

这样：
- 已报名主部落的账号，回到主部落表单可以修改。
- 但在新建二部落表单时不能再选这个账号。

账号卡片显示：
- 当前页已选：已选择
- 其他页已用：已报名：部落名
- 可选：可报名

==================================================
八、继续报名时不能重复部落/账号
==================================================

继续报名其他部落 addSignupPage 时：

1. 如果所有账号都已经被报名/占用：
   toast：所有账号都已报名
   return

2. 如果所有 event.clans 都已经创建了 signupPage：
   toast：所有联赛部落都已创建报名表单
   return

3. 新建 page 时不要自动选择已经使用过的部落。
   可以让用户手动选择剩余部落。

4. 部落列表里，如果某个部落已经在其他 page 使用：
   - 可以显示“已创建表单”
   - 不允许在新 page 选择
   - 但当前 page 自己已选择的部落仍可显示为 active

==================================================
九、删除或清空表单
==================================================

如果用户新增了一个空白表单页但不想填，需要允许删除。

新增：
removeCurrentSignupPage()

规则：
- 如果当前 page.status === 'submitted'，不要直接删除，因为这代表真实报名记录。
- 已提交记录不能前端直接删除，除非后端有 cancelSignup 接口。
- 对已提交表单，只允许修改，不允许删除。
- 对空白未提交表单，可以删除。
- 如果只有一个空白表单，删除后自动创建一个新的空白表单。

按钮文案：
- 空白表单：删除此报名表
- 已提交表单：已报名，可修改

==================================================
十、后端补充：支持取消报名可选
==================================================

如果现在 signupService 没有 cancelSignup，可以先不做取消。

但页面不要提供“取消报名”按钮，避免功能不完整。

如果要做取消：
- 后端新增 action cancelSignup
- 按 eventId + playerTag + openid 校验
- 删除或标记 cancelled
- 前端取消后 invalidateMySignups
这次可以暂不实现。

==================================================
十一、WXML 文案调整
==================================================

根据 signupMode 调整文案：

没有报名：
- 页面提示：选择报名部落和账号
- 按钮：提交报名

已有报名：
- 页面提示：你已提交报名，可修改信息后保存
- 按钮：保存修改
- 继续报名按钮：继续报名其他部落

每个 tab：
- 未提交：第N组 未提交
- 已提交：部落名 已报名
- 当前编辑：高亮

提交结果：
不再只显示单个 submitResult。
改成当前 page 的 submitResults：

成功：
账号名 报名成功 / 已更新

失败：
账号名 失败原因

==================================================
十二、下拉刷新规则
==================================================

onPullDownRefresh 应该：

1. forceRefresh open event
2. forceRefresh boundPlayers
3. forceRefresh mySignups
4. 如果当前表单里有已选账号，可选择性 forceRefresh 这些账号的 playerFull
5. 结束后 stopPullDownRefresh

不要下拉刷新后把用户正在编辑但未提交的空白表单直接覆盖掉。

处理方式：
- 如果当前存在未提交 editing page，刷新 mySignups 后保留这些本地 editing page。
- 已提交 page 以服务端 records 为准重建。
- 本地未提交 page append 到后面。

==================================================
十三、避免缓存导致旧数据
==================================================

以下操作后必须 forceRefresh getMySignups：

1. submitCurrentSignupPage 成功
2. 用户从 step/result 回到表单
3. 页面 onShow 检测到 league signup dirty
4. 下拉刷新

实现建议：
- data 增加 mySignupsLoadedAt
- 不要长期相信 submittedSignups 本地数据
- 以服务端 getMySignups 为最终来源

==================================================
十四、验收标准
==================================================

1. 第一次进入没有报名：
   - 显示空白表单。
   - 选择部落。
   - 多选账号。
   - 提交后每个账号单独报名成功。

2. 报名成功后不退出页面：
   - 当前表单显示已提交。
   - 可点击继续报名其他部落。

3. 继续报名：
   - 新增当前页面内的新表单页。
   - 已报名账号在新表单里禁用。
   - 可以选择新的部落和剩余账号。

4. 再次从联盟页点击我要报名进入：
   - 自动读取已有报名。
   - 页面显示“已报名，可修改”。
   - 已报名部落和账号自动回填。
   - 按钮显示“保存修改”。

5. 修改已有报名：
   - 改匹配值、英雄出战、备注后提交。
   - 后端更新同一条 eventId + playerTag 记录。
   - 不新增重复记录。

6. 一个账号不能同时报名两个部落：
   - 前端禁止选择。
   - 后端 eventId + playerTag 去重保证最终只有一条。

7. 缓存正确：
   - 提交后再次进入不会看到旧状态。
   - 下拉刷新一定获取最新报名记录。
   - leagueDomain 相关缓存被正确失效。

8. 旧报名数据仍能展示。
9. 微信开发者工具无 JS/WXML/WXSS 报错。