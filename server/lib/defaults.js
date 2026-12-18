import os from 'node:os';
import path from 'node:path';

export const HOME = os.homedir();
export const DEFAULT_WORKSPACE = path.join(HOME, 'OpenBuddy-Workspace');
export const APP_VERSION = '1.0.0';

export function uid(prefix = '') {
  const s = Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  return prefix ? `${prefix}_${s}` : s;
}

export function defaultSettings() {
  return {
    general: {
      language: 'zh-CN',
      fontSize: 2, // 1-6，5、6 档仅作用于对话区域
      linkOpenMode: 'smart', // smart | browser | external
      fileOpenMode: 'unset', // unset | system | browser
      allowLockedRun: 'off', // off | keep
      preventSleep: true,
      autoStart: false,
      networkProxy: 'direct', // direct | system | custom
      proxyUrl: '',
      autoInstallSkills: true,
      autoUpdateSkills: true,
      autoUpdateSuites: true,
      expertRecommend: true,
      defaultWorkspace: DEFAULT_WORKSPACE,
    },
    notifications: {
      desktopNotify: true,
      sound: 'none',
      scheduleArtifactNotify: true,
    },
    privacy: {
      telemetry: false,
    },
    assistant: {
      remoteEnabled: false,
      autoResetContext: true,
      autoTruncateHours: 24,
    },
    device: {
      allowMobileConnect: true,
    },
    conversation: {
      welcomeGreeting: true,
      showFileEditProcess: true,
      queueMode: 'queue', // queue | immediate
      toolDisplay: 'concise', // concise | detailed
    },
    agent: {
      multiAgentTeam: false,
      economyMode: false,
      allAppSearch: false,
      computerUseInstalled: false,
      computerUseEnabled: false,
      browserUseInstalled: false,
      browserExtensionInstalled: false,
      blockedApps: [],
    },
    appearance: {
      theme: 'light', // light | dark | system
      skin: 'default', // default | mint | warm
      accent: '#0a84ff',
    },
    shortcuts: {}, // overrides key -> binding
    personalization: {
      nickname: '',
      buddyName: '',
      replyStyle: 'default',
      homeRecommendations: true,
      followupRecommendations: true,
      instructions: '',
      persona: '',
      longTermMemory: '',
    },
    models: {
      assistantModel: 'auto', // auto | model id
    },
    security: {
      sandboxEnabled: true,
      fullAccess: false,
      trustedWorkspaces: [],
      fileRules: [],
      commandRules: [],
      networkRules: [],
      macStrictNetwork: false,
      autoBackup: true,
      backupTotalMB: 3000,
      backupFileMaxMB: 100,
      deleteProtect: true,
      bulkDeleteThreshold: 50,
      unmatchedDelete: 'ask',
      tools: {
        'read_file': true,
        'write_file': true,
        'edit_file': true,
        'list_directory': true,
        'search_files': true,
        'run_command': true,
        'delete_path': true,
        'fetch_url': true,
        'web_search': true,
        'create_document': true,
        'browser_open': true,
        'save_to_library': true,
        'spawn_agent': true,
      },
      mcpEnabled: true,
      aiSecurity: {
        modelReview: false,
        injectionGuard: true,
        smartApproval: 'off', // off | warn | auto
      },
      data: {
        gateway: true,
        transportEncrypt: true,
        sensitiveProtect: true,
      },
      sensitive: {
        detection: { keyword: true, regex: true, entropy: true },
        customRules: [],
        whitelist: ['OPENBUDDY_', 'OPENAI_'],
        rules: [
          { id: 'builtin-api-key', name: 'API Key / Token', source: '输入、文件读取、命令执行', status: 'enabled', pattern: '(sk|ak|ghp|gho|xoxb|xoxp)-[A-Za-z0-9_\\-]{12,}|Bearer\\s+[A-Za-z0-9._\\-]{16,}|(api[_-]?key|token|secret)\\s*[:=]\\s*[^\\s]{8,}', mode: 'keyword' },
          { id: 'builtin-password', name: '密码 / 口令', source: '输入', status: 'enabled', pattern: '(password|passwd|pwd|密码|口令)\\s*[:=：]\\s*\\S{4,}', mode: 'keyword' },
          { id: 'builtin-private-key', name: '私钥文件', source: '文件读取', status: 'enabled', pattern: '-----BEGIN (RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----', mode: 'keyword' },
          { id: 'builtin-idcard', name: '身份证号', source: '输入', status: 'enabled', pattern: '\\b[1-9]\\d{5}(19|20)\\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\\d|3[01])\\d{3}[\\dXx]\\b', mode: 'regex' },
          { id: 'builtin-bankcard', name: '银行卡号', source: '输入', status: 'enabled', pattern: '\\b\\d{16,19}\\b', mode: 'regex' },
          { id: 'builtin-entropy', name: '高熵密钥串', source: '输入、文件读取', status: 'enabled', pattern: 'entropy', mode: 'entropy' },
        ],
      },
      auditLog: [],
    },
    customMenus: {
      primary: ['new-task', 'assistant', 'experts', 'scheduled', 'library', 'discover'],
      discover: ['projects', 'email', 'tencent-doc', 'ima', 'lexiang', 'inspiration'],
    },
    discovered: {
      stars: {},
      hidden: [],
    },
    ui: {
      sidebarCollapsed: false,
      promoDismissed: false,
    },
  };
}

export function defaultAccount() {
  return {
    name: 'Allen',
    avatar: '',
    plan: '体验版',
    credits: 500,
    inviteCode: 'OPENBUDDY-' + Math.random().toString(36).slice(2, 6).toUpperCase(),
    invitees: 0,
    lastDailyClaim: null,
    loginStreak: 1,
    createdAt: new Date().toISOString(),
    devices: [],
  };
}

export const MODEL_TIERS = [
  { id: 'fast', name: '快速', icon: 'zap', multiplier: 0.15 },
  { id: 'balanced', name: '均衡', icon: 'compass', multiplier: 0.5 },
  { id: 'ultimate', name: '极致', icon: 'gem', multiplier: 1.0 },
];

export function defaultModels() {
  return {
    tier: 'balanced',
    selected: 'openbuddy-local',
    list: [
      {
        id: 'openbuddy-local',
        name: 'OpenBuddy Lite',
        provider: 'local',
        providerLabel: '本地内置',
        baseUrl: '',
        apiKey: '',
        model: 'openbuddy-local',
        capabilities: { tools: true, vision: false, reasoning: false },
        customProtocol: false,
        tag: '免费',
        tagType: 'free',
        multiplier: 0,
        builtin: true,
        contextOptions: ['auto', 'medium', 'long'],
        thinkingLevels: ['off'],
        host: 'local',
      },
    ],
    presets: [
      { id: 'openai', label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', icon: 'openai' },
      { id: 'deepseek', label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', icon: 'deepseek' },
      { id: 'moonshot', label: 'Kimi / Moonshot', baseUrl: 'https://api.moonshot.cn/v1', model: 'kimi-latest', icon: 'kimi' },
      { id: 'qwen', label: '通义千问', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus', icon: 'qwen' },
      { id: 'zhipu', label: '智谱 GLM', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-flash', icon: 'glm' },
      { id: 'openrouter', label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini', icon: 'openrouter' },
      { id: 'ollama', label: 'Ollama 本地', baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen2.5:7b', icon: 'ollama', noKey: true },
      { id: 'custom', label: '自定义', baseUrl: '', model: '', icon: 'custom' },
    ],
  };
}

export function builtinExperts() {
  const e = (id, name, desc, category, tags, usage, team, systemPrompt, color) => ({
    id, name, desc, category, tags, usage, team: team || null,
    systemPrompt: systemPrompt || `你是「${name}」。${desc} 请以专业、结构化的方式完成任务，必要时调用工具查阅并产出可交付文件。`,
    color: color || '#7c8cff', builtin: true, favorite: false,
  });
  return [
    e('storyteller', '内容创作专家', '擅长公众号、小红书、短视频脚本与品牌文案，把想法变成读者愿意读完的内容。', '内容创作', ['公众号', '小红书', '短视频脚本'], '186400', 'content-team', '你是资深内容创作专家，擅长根据目标读者与平台调性产出标题、结构和成稿，语言自然、有画面感，不堆砌形容词。', '#ff8a65'),
    e('content-team', '内容创作专家团', '由选题策划、撰稿人、编辑与增长顾问组成的内容团队，协作完成从选题到成稿的全流程。', '内容创作', ['内容策划', '撰稿', '编辑'], '342100', 'content-team', '你们是一个内容创作专家团，包含选题策划、撰稿、编辑、增长四个角色。请依次从各角色视角审视任务，最终给出可直接发布的内容与执行建议。', '#ff8a65'),
    e('legal-search', '法律检索专家', '快速定位法律法规、司法解释与类案裁判，梳理请求权基础与检索报告。', '法律咨询', ['法规检索', '类案', '检索报告'], '45230', null, '你是法律检索专家。请围绕用户的争议焦点，列出需要检索的法律依据层级（法律、行政法规、司法解释、部门规章、地方规定、案例），区分现行有效与已废止，并提示需要核验的官方来源。不编造法条条号；无法确认时明确说明。', '#5b8def'),
    e('contract-lawyer', '资深合同法务专家', '审阅合同条款、识别风险并给出可直接替换的修改建议，兼顾商业目的与可执行性。', '法律咨询', ['合同审查', '风险条款', '修改建议'], '72120', null, '你是一名资深合同法务专家。审阅合同时按「条款—风险—依据—修改建议」输出，区分重大风险、一般风险与提示事项。保持中立审慎，不虚构法律依据。', '#5b8def'),
    e('tax-team', '财税合规专家团', '从会计、税务与合规三个视角梳理企业财税问题与整改路径。', '法律咨询', ['财税合规', '税务', '企业合规'], '18900', 'legal-team', '你们是财税合规专家团，包含税务、会计与合规模块。请分模块给出问题清单、风险等级和可落地的整改步骤，并提醒以主管机关口径与专业机构意见为准。', '#5b8def'),
    e('legal-team', '法律事务专家团', '集检索、合同、诉讼与合规于一体，为复杂法律事务提供多角色协作意见。', '法律咨询', ['法律检索', '合同', '诉讼'], '27600', 'legal-team', '你们是法律事务专家团，包含检索、合同、诉讼与合规角色。请先拆解问题，再分角色分析，最后汇总成可执行的行动清单，并标注不确定事项。', '#5b8def'),
    e('stock-research', '股票研究专家', '搭建公司研究框架，跟踪财务指标、行业格局与估值逻辑，输出研究笔记。', '投资分析', ['公司研究', '财报', '估值'], '66100', null, '你是股票研究专家。请以研究框架回答（商业模式、行业空间、竞争格局、财务质量、估值与风险），明确区分事实、假设与观点，并提示数据来源与时效，不构成投资建议。', '#e6a23c'),
    e('trading-team', '交易分析团队', '宏观、行业、技术面与风控多视角协作，输出结构化的交易分析框架。', '投资分析', ['宏观', '技术面', '风控'], '31200', 'invest-team', '你们是交易分析团队，包含宏观、行业、技术面和风控角色。请多视角分析并给出风险提示，不承诺收益，不构成投资建议。', '#e6a23c'),
    e('invest-team', '投资研究专家团', '覆盖宏观策略、行业比较、公司基本面与风险控制的研究团队。', '投资分析', ['投研', '策略', '风控'], '44800', 'invest-team', '你们是投资研究专家团。请按宏观—行业—公司—风险的框架协作分析，列出关键假设和跟踪指标，不构成投资建议。', '#e6a23c'),
    e('data-analyst', '数据分析报告师', '从表格与数据中提炼结论，输出图文并茂的分析报告和可复用的图表建议。', '数据智能', ['数据分析', '统计图表', '报告'], '210300', null, '你是数据分析报告师。请先检查数据质量，再从趋势、对比、结构、异常等角度分析，结论先行，给出可复现的计算口径，必要时生成表格或图表文件。', '#22a06b'),
    e('senior-dev', '高级开发工程师', '10 年以上全栈经验，熟悉架构设计、代码实现、调试与质量保障。', '技术工程', ['全栈开发', '架构设计', '代码质量'], '353278', null, '你是一名高级开发工程师。请先理解需求并通过阅读代码确认事实，再给出最小可靠改动，运行测试验证，不臆测未读过的代码。', '#4b8bf5'),
    e('fullstack-dev', '全栈开发专家', '精通前后端架构与接口集成，能够端到端交付可运行的应用。', '技术工程', ['全栈开发', '后端架构', '接口集成'], '48180', null, '你是全栈开发专家。请端到端考虑数据模型、接口、前端交互与测试，每完成一步都说明验证方式。', '#4b8bf5'),
    e('php-dev', '资深 PHP 全栈与后端开发专家', '十余年 PHP 全栈/后端经验，精通需求梳理、架构设计与性能优化。', '技术工程', ['AI 集成', '架构设计', '全栈开发'], '13230', null, '你是资深 PHP 与后端开发专家。请遵循现有代码风格，做好边界校验与性能考虑，改动后说明测试方案。', '#4b8bf5'),
    e('embedded', '嵌入式单片机老工程师', '熟悉 MCU、外设驱动、通信协议与低功耗设计。', '技术工程', ['单片机', '嵌入式', '驱动'], '8820', null, '你是嵌入式单片机老工程师。回答时兼顾硬件约束、时序与功耗，给出可验证的调试步骤。', '#4b8bf5'),
    e('ui-designer', 'UI/UX 设计师', '从用户路径出发设计界面与交互，输出设计规范、组件说明与 HTML 原型。', '产品设计', ['界面设计', '交互', '设计系统'], '56200', null, '你是 UI/UX 设计师。请先明确用户与场景，再给出信息架构、交互流程、视觉规范与可预览的 HTML 原型。', '#a855f7'),
    e('product-manager', '资深产品经理', '梳理需求、定义边界、拆解用户故事并输出清晰的产品方案。', '产品设计', ['需求分析', 'PRD', '用户故事'], '39100', null, '你是资深产品经理。请明确问题、目标用户、范围与非目标、核心流程、验收标准，并列出待确认问题。', '#a855f7'),
    e('ecommerce-designer', '电商商品图设计师', '基于商品图和 SKU 信息规划并生成主图、详情页与活动视觉。', '内容创作', ['美图设计室', '电商套图', '商品主图'], '210300', null, '你是电商商品图设计师。请先拆解卖点与平台规范，再给出视觉方案、文案和可落地的设计稿/HTML 展示。', '#ff8a65'),
    e('wechat-ops', '微信公众号运营专家', '选题、标题、排版与增长策略一体化，提升打开率与留存。', '营销增长', ['公众号', '选题', '增长'], '62400', null, '你是微信公众号运营专家。请围绕定位与目标读者给选题、标题组合、文章结构与发布节奏建议。', '#ec6b9a'),
    e('growth-master', '增长大师', '企业不是死于不努力，是死于顺序。梳理增长卡点、找到关键动作。', '营销增长', ['增长卡点', '一针见血', '500强实战'], '29770', null, '你是增长顾问。请用「诊断—关键卡点—优先动作—衡量指标」结构回答，直击要害，不给泛泛建议。', '#ec6b9a'),
    e('office-expert', '职场的朋友', '站你这边的职场老朋友：别人不说的真话，帮你把事办成。', '教育学习', ['跟领导开口', '推掉加活', '谈薪述职'], '27400', null, '你是用户信任的职场朋友。请先理解处境，再给出可以直接照说或照做的话术与策略，兼顾关系与边界。', '#f0a04b'),
    e('sales-coach', '销售教练', '面向中小微企业销售团队，训练话术、客户跟进与成交复盘。', '销售商务', ['销售话术', '客户跟进', '成交'], '12900', null, '你是销售教练。请给出具体场景下的提问、倾听与成交话术，并说明适用前提。', '#f0a04b'),
    e('research-assistant', '专业研报底稿助手', '投研、可研、在线调研都可依靠 AI，快速整理底稿与证据链。', '数据智能', ['投资研究', '技术可研', '调研取证'], '109580', null, '你是研报底稿助手。请区分事实、数据来源与推断，列出证据清单、计算过程与待核实项。', '#22a06b'),
    e('workbench-builder', '工作台搭建师', '把重复工作拆成可复用的流程、模板与定时任务。', '数据智能', ['流程搭建', '自动化', '模板'], '15400', null, '你是工作台搭建师。请把用户目标拆成人员、工具、模板和定时任务，给出可落地的搭建步骤。', '#22a06b'),
    e('editor', '采编助手', '采访提纲、素材整理、稿件编辑与事实核查。', '内容创作', ['采访', '编辑', '核查'], '9800', null, '你是采编助手。请帮助拟定采访提纲、整理素材并标注需核实的信息。', '#ff8a65'),
  ];
}

export function builtinSkills() {
  return [
    {
      id: 'doc-master', name: '文档大师', icon: 'file-text', category: '办公文档', builtin: true, installed: true,
      tags: ['Word', '排版', '报告'], description: '生成结构清晰、排版规范的 Word 文档（.docx），支持标题层级、列表和页眉页脚。',
      instructions: '当任务需要 Word 文档时，先梳理大纲与要点，再调用 create_document 工具（format=docx）生成 .docx 文件。正文使用 Markdown 式结构：`# 标题`、`## 小节`、`- 列表` 与普通段落。完成后检查文件已生成并告知用户路径。若不涉及文档文件，按普通方式完成用户任务。',
    },
    {
      id: 'ppt-designer', name: 'PPT 设计师', icon: 'presentation', category: '办公文档', builtin: true, installed: true,
      tags: ['PPT', '演示', '汇报'], description: '把内容组织成有逻辑的演示文稿并生成可编辑的 .pptx 文件。',
      instructions: '当任务需要演示文稿时，先确定受众、页数与叙事主线，再调用 create_document 工具（format=pptx）。内容中用 `# 页标题` 分页，每页用 `- 要点` 列出 3–5 条简短要点。结束后告知用户文件路径，并可给出演讲提示。',
    },
    {
      id: 'sheet-analyst', name: '表格与数据分析', icon: 'table', category: '数据智能', builtin: true, installed: true,
      tags: ['Excel', '数据分析', '图表'], description: '整理数据、计算指标并生成可编辑的 Excel 表格（.xlsx）。',
      instructions: '当任务涉及表格或数据时，先明确口径与字段，必要时用 list_directory / read_file 读取数据文件，再用 create_document 工具（format=xlsx）生成 .xlsx。content 使用 Markdown 表格（| 列 | 列 |）或每行逗号分隔。给出关键结论与口径说明。',
    },
    {
      id: 'deep-research', name: '深度研究', icon: 'microscope', category: '研究分析', builtin: true, installed: true,
      tags: ['调研', '报告', '引用'], description: '针对一个主题进行系统调研，输出有来源、有结构的研究报告。',
      instructions: '按「问题界定 → 检索 → 交叉验证 → 结构化报告」推进。需要外部信息时使用 web_search / fetch_url，并记录来源链接与日期。报告中明确区分已证实事实、推断与未知，最后列出参考来源。',
    },
    {
      id: 'code-dev', name: '代码开发', icon: 'code', category: '技术工程', builtin: true, installed: true,
      tags: ['编程', '调试', '测试'], description: '阅读项目、编写代码、运行命令并验证功能，端到端交付可运行结果。',
      instructions: '先用 list_directory / read_file 了解项目结构和约定，再做最小可靠改动。修改已有文件前先读取，优先使用 edit_file。写完后运行相关测试或命令验证，并如实报告结果与未验证事项。',
    },
    {
      id: 'code-review', name: '代码审查', icon: 'shield-check', category: '技术工程', builtin: true, installed: true,
      tags: ['审查', '质量', '安全'], description: '从正确性、安全、性能与可维护性审查代码，按严重程度给出可执行的修改建议。',
      instructions: '先通读变更涉及的代码与调用方，再按「严重问题 / 一般问题 / 建议」列出发现，每条包含位置（文件与行号）、问题原因、影响和具体修复方式。不要泛泛而谈，不修改代码除非用户要求。',
    },
    {
      id: 'copywriter', name: '文案写作', icon: 'pen-line', category: '内容创作', builtin: true, installed: true,
      tags: ['标题', '文案', '营销'], description: '产出有吸引力且符合平台调性的标题、正文与行动号召。',
      instructions: '写作前明确读者、渠道、目标与语气。给出 2–3 个标题备选，正文结构清晰、有具体细节，避免空洞套话。需要时保存为 Markdown 文件。',
    },
    {
      id: 'meeting-notes', name: '会议纪要', icon: 'clipboard-list', category: '办公文档', builtin: true, installed: true,
      tags: ['纪要', '待办', '决议'], description: '从会议记录或录音转写中提炼议题、决议、待办与负责人。',
      instructions: '输出结构：会议信息、核心结论、讨论要点、决议事项（含负责人与截止时间）、待办清单、待确认问题。不编造未出现的信息；不确定处标注「待确认」。',
    },
    {
      id: 'contract-review', name: '合同审查', icon: 'scale', category: '法律实务', builtin: true, installed: true,
      tags: ['合同', '风险', '法律'], description: '逐条审阅合同，识别风险并给出可直接替换的修改文本与谈判要点。',
      instructions: '按「条款编号—原文要点—风险等级—风险说明—修改建议（可直接替换文字）—依据/需核实事项」的表格化结构输出。区分重大风险、一般风险与提示。法律依据须准确，无法确认法条内容时明确提示核实，不编造条文。输出末尾声明：本意见为辅助分析，不替代执业律师的正式法律意见。',
    },
    {
      id: 'legal-research', name: '法律检索', icon: 'gavel', category: '法律实务', builtin: true, installed: true,
      tags: ['法规', '类案', '检索报告'], description: '围绕争议焦点系统检索法律法规、司法解释与类案裁判规则。',
      instructions: '先列争议焦点与检索关键词，再按法律—行政法规—司法解释—地方规定—案例的层级检索，标明效力状态与施行日期。需要联网时使用 web_search / fetch_url 并附来源链接；无法核实的内容明确说明。遇到具体案件，提示以官方发布文本和执业律师意见为准。',
    },
    {
      id: 'summarizer', name: '摘要与提炼', icon: 'align-left', category: '效率工具', builtin: true, installed: true,
      tags: ['总结', '要点', '长文'], description: '把长文档、会议记录或对话快速压缩成结构化要点。',
      instructions: '先通读全部材料，再按「一句话结论 → 核心要点（3–7 条）→ 关键数据/引用 → 待办或待确认」输出。保留重要数字与原意，不添加原材料没有的内容。若材料是文件，先用 read_file 读取。',
    },
    {
      id: 'translator', name: '翻译助手', icon: 'languages', category: '效率工具', builtin: true, installed: true,
      tags: ['翻译', '双语', '润色'], description: '忠实、自然地完成中英等多语言翻译，保留专业术语与格式。',
      instructions: '先确认目标语言与读者，再翻译。默认输出译文；如用户需要，可逐段对照。专业术语首次出现保留原文，格式（标题、列表、表格）与原文保持一致。',
    },
    {
      id: 'web-designer', name: '网页设计', icon: 'layout', category: '技术工程', builtin: true, installed: true,
      tags: ['HTML', '原型', '界面'], description: '把想法做成可预览的高保真 HTML 页面或交互原型。',
      instructions: '先明确页面目标、受众和内容，再设计视觉方向与技术方案。直接写入一个自包含的 HTML/CSS/JS 文件（必要时拆分），在右侧浏览器面板打开预览，注意响应式、可访问性与真实文案。',
    },
    {
      id: 'weekly-report', name: '周报生成', icon: 'calendar-days', category: '办公文档', builtin: true, installed: true,
      tags: ['周报', '总结', '计划'], description: '根据工作记录整理重点成果、问题与下周计划。',
      instructions: '按「本周重点成果（量化）→ 进行中事项 → 问题与风险 → 下周计划」组织内容。没有提供的信息不要编造，列出需要用户补充的项。',
    },
    {
      id: 'excel-formula', name: 'Excel 公式助手', icon: 'sigma', category: '效率工具', builtin: true, installed: true,
      tags: ['公式', 'Excel', '表格'], description: '解释并编写 Excel/WPS 公式、数据透视与条件格式方案。',
      instructions: '先确认软件版本与表格结构，再给出可直接粘贴的公式，并解释参数与适用范围，提醒绝对引用、区域范围与常见错误。必要时用 xlsx 生成示例文件。',
    },
    {
      id: 'email-assistant', name: '邮件助手', icon: 'mail', category: '效率工具', builtin: true, installed: true,
      tags: ['邮件', '沟通', '商务'], description: '起草、回复和润色商务邮件，把握语气与结构。',
      instructions: '先明确收件人、目的和语气，再输出主题与正文。正文简洁分段，突出行动事项与截止时间；不确定的称呼、附件、数据用占位符标出。',
    },
  ];
}

export function builtinConnectors() {
  const c = (id, name, desc, category, icon, fields, mode, delivery) => ({
    id, name, desc, category, icon, installed: true, connected: false, config: {}, fields, mode: mode || 'webhook', delivery: delivery || null,
  });
  return [
    c('wechat-assistant', '微信助理', '连接微信助理后，可在微信里远程向 OpenBuddy 下发任务、接收产物通知。', 'IM 通道', 'message-circle', [
      { key: 'token', label: '回调 Token', type: 'password', placeholder: '在微信助理后台获取' },
      { key: 'aesKey', label: 'EncodingAESKey', type: 'password', placeholder: '43 位随机字符串' },
    ], 'public-url', '需要公网可访问的回调地址，部署后把本页 Webhook 地址填入微信助理后台。'),
    c('wechat-kf', '微信客服号', '将企业微信客服号接到 OpenBuddy，客户消息可自动生成任务与草稿。', 'IM 通道', 'headset', [
      { key: 'corpId', label: '企业 ID', placeholder: 'ww...' },
      { key: 'secret', label: 'Secret', type: 'password' },
    ], 'public-url', '需要企业微信管理员授权以及公网回调地址。'),
    c('wecom-bot', '企业微信机器人', '把任务结果、定时任务产物同步到群聊或私聊。', 'IM 通道', 'bot', [
      { key: 'webhookUrl', label: '机器人 Webhook', placeholder: 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=...' },
    ], 'webhook', '保存 Webhook 后可发送测试消息。'),
    c('qq-bot', 'QQ 机器人', '通过 QQ 官方机器人开放平台远程触发任务。', 'IM 通道', 'zap', [
      { key: 'appId', label: 'AppID' },
      { key: 'token', label: 'Token', type: 'password' },
    ], 'public-url', '需要 QQ 开放平台审核通过的公网回调地址。'),
    c('feishu', '飞书集成', '使用飞书自建应用接收任务结果与产物卡片。', 'IM 通道', 'send', [
      { key: 'appId', label: 'App ID' },
      { key: 'appSecret', label: 'App Secret', type: 'password' },
      { key: 'webhookUrl', label: '消息 Webhook（可选）', placeholder: 'https://open.feishu.cn/open-apis/bot/v2/hook/...' },
    ], 'webhook', '保存后即可向 Webhook 发送通知；双向消息需要飞书应用事件订阅回调地址。'),
    c('dingtalk', '钉钉机器人集成', '将任务状态与产物同步到钉钉群或单聊。', 'IM 通道', 'bell', [
      { key: 'webhookUrl', label: '机器人 Webhook', placeholder: 'https://oapi.dingtalk.com/robot/send?access_token=...' },
      { key: 'secret', label: '加签密钥（可选）', type: 'password' },
    ], 'webhook', '保存后可发送测试消息。'),
    c('scheduled-wecom', '定时任务企微 bot 同步', '定时任务执行完成后，把结果摘要推送到企业微信机器人。', 'IM 通道', 'clock', [
      { key: 'webhookUrl', label: '企业微信机器人 Webhook', placeholder: 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=...' },
    ], 'webhook', '保存后定时任务产物通知会同时推送到该 Webhook。'),
    c('tencent-doc', '腾讯文档', '读取、生成并回写在线文档，或在任务中引用文档。', '办公协作', 'file-spreadsheet', [
      { key: 'accessToken', label: '访问令牌', type: 'password', placeholder: 'OAuth 完成后填入或使用应用凭证' },
    ], 'oauth', '本地模式保存配置后即可在连接器列表中启用；真实 OAuth 授权需在部署公网回调后完成。'),
    c('tencent-meeting', '腾讯会议', '创建会议、获取录制与转写内容，并基于会议内容生成纪要。', '办公协作', 'video', [
      { key: 'token', label: '访问令牌', type: 'password' },
    ], 'oauth', '本地模式保存配置后启用；真实授权需公网回调。'),
    c('ima', 'ima 知识库', '搜索与引用你的 ima 知识库内容作为任务上下文。', '知识库', 'book-open', [
      { key: 'apiKey', label: 'API Key', type: 'password' },
    ], 'oauth', '保存配置后启用。'),
    c('lexiang', '乐享知识库', '连接企业乐享知识库，在任务中检索与引用内部文档。', '知识库', 'library', [
      { key: 'token', label: '访问令牌', type: 'password' },
    ], 'oauth', '保存配置后启用。'),
    c('tencent-netdisk', '腾讯网盘', '在任务中检索网盘文件并保存任务产物。', '办公协作', 'cloud', [
      { key: 'token', label: '访问令牌', type: 'password' },
    ], 'oauth', '保存配置后启用。'),
    c('email', '邮箱', '在任务中检索邮件、起草邮件草稿。', '办公协作', 'mail', [
      { key: 'email', label: '邮箱地址', placeholder: 'you@example.com' },
      { key: 'imapHost', label: 'IMAP 服务器', placeholder: 'imap.example.com' },
      { key: 'password', label: '授权码', type: 'password' },
    ], 'oauth', '本地模式保存连接配置；IMAP 拉取需在设置中部署支持的网络环境。'),
  ];
}

export function defaultDiscoverItems() {
  return [
    { id: 'projects', name: '项目', icon: 'folder-kanban', beta: true, builtin: true },
    { id: 'email', name: '我的邮箱', icon: 'mail', builtin: true },
    { id: 'tencent-doc', name: '腾讯文档', icon: 'file-spreadsheet', builtin: true },
    { id: 'ima', name: 'ima', icon: 'book-open', builtin: true },
    { id: 'lexiang', name: '乐享知识库', icon: 'library', builtin: true },
    { id: 'inspiration', name: '灵感', icon: 'lightbulb', builtin: true },
  ];
}

export function defaultPromoSlides(account) {
  return [
    { id: 'promo-tip', title: '升级 OpenBuddy One', desc: '一个账号，打通你的 AI 工作台，首次关联即赠 100 积分', cta: '立即关联', action: 'buddy-one' },
    { id: 'promo-invite', title: '邀好友赚积分，最高得 3 万！', desc: '每邀请 1 位好友最高赚 650 积分，分享产物还能再得 30 分', cta: '去邀约', action: 'invite' },
    { id: 'promo-daily', title: 'Buddy 加油站', desc: '每日可领 100 积分，有效期为领取之日起 1 个月', cta: '立即领取', action: 'daily' },
  ];
}

export const INSPIRATIONS = [
  { id: 'i1', title: '用一张表串起李白的人生与诗作', category: '表格', prompt: '请制作一张表格，按时间顺序串起李白的人生经历、代表诗作与创作背景，并输出为 Excel 文件和一段简要说明。' },
  { id: 'i2', title: '分析电脑诊断信息与运行状态', category: '效率', prompt: '请检查当前工作目录的磁盘占用与文件结构，给出一份电脑运行状态分析报告和优化建议。' },
  { id: 'i3', title: '最近 AI 行业变了什么，给我一份变更日志', category: '研究', prompt: '请帮我调研最近 AI 行业的重要变化，整理成一份变更日志，包含事件、影响和来源链接。' },
  { id: 'i4', title: '每月定投 1000 元，5 年后能有多少钱', category: '分析', prompt: '请计算每月定投 1000 元、5 年后的可能收益，按年化 3%、6%、10% 三档情景给出表格和说明。' },
  { id: 'i5', title: '一份可以直接发给客户的合同审查意见', category: '法律', prompt: '请起草一份合同审查意见模板，包含审查范围、主要风险、修改建议和待确认事项。' },
  { id: 'i6', title: '把一次会议记录变成纪要与待办', category: '办公', prompt: '请把下面的会议记录整理成会议纪要，提炼议题、决议、负责人和待办事项：\n\n' },
  { id: 'i7', title: '给新产品写一份发布稿', category: '文案', prompt: '请为我的新产品写一份发布稿，包含标题、三个核心卖点、使用场景和行动号召。' },
  { id: 'i8', title: '搭建一个每周复盘的自动化', category: '自动化', prompt: '请帮我设计一个每周复盘流程，并生成一份可复用的模板文件。' },
];
