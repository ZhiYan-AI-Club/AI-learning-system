from docx import Document
from docx.shared import Cm,Pt,RGBColor
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT
from docx.enum.text import WD_TAB_ALIGNMENT
from pathlib import Path
D=Document();s=D.sections[0];s.page_width=Cm(21);s.page_height=Cm(29.7);s.left_margin=s.right_margin=Cm(2);s.top_margin=Cm(2.1);s.bottom_margin=Cm(2);s.header_distance=s.footer_distance=Cm(1)
ink='17324A';teal='006E68';grey='455E70';mint='E2F4EF';pale='EFF4F8';white='FFFFFF';gold='89521A';warm='FFF2DC'
D.core_properties.title='个性化学习研究室｜网站设计说明书';D.core_properties.author='社团研究组 · 设计讨论稿'
def run(p,text,size=11,color=ink,b=False):
 r=p.add_run(text);r.bold=b;r.font.name='Calibri';r.font.size=Pt(size);r.font.color.rgb=RGBColor.from_string(color);r._element.get_or_add_rPr().rFonts.set(qn('w:eastAsia'),'微软雅黑');return r
def fmt(p,before=0,after=5,line=1.3):
 f=p.paragraph_format;f.space_before=Pt(before);f.space_after=Pt(after);f.line_spacing=line*0.85;return p
def para(text,size=11,color=ink,b=False,before=0,after=5,style=None):
 p=fmt(D.add_paragraph(style=style),before,after);run(p,text,size,color,b);return p
def h(text):para(text,14,teal,True,10,5,'Heading 2')
def page(n,title,desc):
 if n>1:D.add_page_break()
 para('设计说明   /   %02d'%n,10,teal,True,0,4);para(title,23,ink,True,0,7,'Heading 1');para(desc,11.5,grey,False,0,9)
def bar(p,a,b):
 fmt(p,0,0);p.paragraph_format.tab_stops.add_tab_stop(Cm(16.9),WD_TAB_ALIGNMENT.RIGHT);run(p,a,9,teal,True);run(p,'\t'+b,9,grey)
bar(s.header.paragraphs[0],'个性化学习研究室    /    社团研究入口','网站设计说明书     •     v0.1')
f=s.footer.paragraphs[0];bar(f,'社团内部讨论稿     /     2026.12.23','设计提案，尚未上线       /       ');field=OxmlElement('w:fldSimple');field.set(qn('w:instr'),'PAGE');f._p.append(field)
def grid(rows,widths,head=True,colors=None,sz=10.5,pad=85):
 t=D.add_table(rows=0,cols=len(widths));t.autofit=False
 for col,w in zip(t.columns,widths):col.width=Cm(w)
 margins=OxmlElement('w:tblCellMar')
 for side,val in [('top',int(pad*.75)),('bottom',int(pad*.75)),('left',135),('right',135)]:
  m=OxmlElement('w:'+side);m.set(qn('w:w'),str(val));m.set(qn('w:type'),'dxa');margins.append(m)
 t._tbl.tblPr.append(margins)
 for i,row in enumerate(rows):
  rr=t.add_row();hdr=head and i==0
  for j,(c,txt,w) in enumerate(zip(rr.cells,row,widths)):
   c.width=Cm(w);c.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.CENTER;bg=colors[i] if colors else ink if hdr else pale if i%2 else 'F8FAFC';sh=OxmlElement('w:shd');sh.set(qn('w:fill'),bg);c._tc.get_or_add_tcPr().append(sh);p=fmt(c.paragraphs[0],0,0,1.21);dark=bg in (ink,teal)
   for k,line in enumerate(txt.split('\n')):run(p,('\n' if k else '')+line,sz,white if dark else gold if bg==warm else teal if j==0 and len(row)>1 else ink,dark or (not j and len(row)>1) or (not k and '\n' in txt))
 return t
def box(a,b,bg=mint):grid([[a+'\n'+b]],[17],False,[bg],11,135)
def note(t):para(t,9.5,grey,False,6,3)
page(1,'个性化学习研究室｜网站设计说明书','首版范围已明确。页面名称、布局、文案与审核流程供社团评审，技术接入方式待现有平台负责人确认。')
box('网站要帮成员完成什么？','第一次接触项目的同学，能看懂一个研究问题，知道哪些结论尚不确定，并把自己的反例准确地交给研究组。')
h('01   入口与使用路径')
para('在现有 AI 平台增加“学习研究室”入口，沿用原站导航和返回路径。成员可以从一个问题开始阅读，也可以直接说出自己的想法，无需先学公式。')
grid([['想了解','首页选问题  →  看案例  →  展开解释与依据'],['有疑问','在当前主题问 AI  →  查看引用  →  返回原文'],['有异议','直接表达或从问答转入  →  编辑草稿  →  本人确认  →  收到回执']],[3.2,13.8],False,[pale,mint,pale])
h('02   首版只提供三项功能')
grid([['功能','交付内容','成员保有的选择'],['理论展示','问题索引、互动案例、证据状态、研究记录与出处。','不登录问答也能按平台开放范围阅读。'],['AI 问答','围绕当前主题解释概念、对照反例、指出证据不足。','可只提问，不向研究组提交。'],['AI 辅助提交意见','整理为可修改的预览，明确接收人、用途和送达状态。','可删除 AI 补充、取消，或只交一句质疑。']],[3.6,7,6.4])
h('03   首版不做什么')
para('不在网页开展正式实验、采集作答或测量元认知；不上传原卷，不生成学生画像、排名或训练计划。研究组只收意见线索，AI 不能自动采纳或改写理论。')
box('阅读导航','第 2 页：首页与视觉规范　｜　第 3 页：理论样稿　｜　第 4 页：AI 问答\n第 5 页：意见提交与审核　｜　第 6 页：上线条件与验收',pale)
page(2,'从一个问题进入研究','首页以问题为入口，字母和公式只出现在需要解释的地方。下图为桌面端内容示意，名称与配色可随现有平台调整。')
grid([['‹ 返回 AI 平台　　　　学习研究室　　　　探索主题　　研究记录　　问 AI'],['一道做对的题，能证明你真的会了吗？\n我们研究的是：离开 AI 后，同学能否更独立地学习。先看两份完全相同的作答，再看看它们分别能说明什么。\n［看一组对照］　　［我想直接提意见］'],['当前进展　｜　已盘点个人学习记录，尚未验证五维模型或提分效果。']],[17],False,[ink,mint,pale],11,135)
grid([['从经历出发','点开后看到什么'],['知道方法，为什么还做不出？','R04–R05　识别、记忆提取与执行的区别。'],['换个题目就不会，是迁移问题吗？','R07　比较新情境、计算量与基础知识。'],['为什么 AI 最后要少帮一点？','R12　比较有人提示和独立完成时的差别。']],[8.1,8.9],True,None,10.5,85)
h('信息层级与导航')
para('主页展示一个主案例和少量相关问题；“全部主题”按作答证据（R01–03）、能力解释（R04–10）、学习帮助（R11–12）分组。“研究记录”属于理论展示，提供版本变化、反例和来源，不另建社区。')
h('呈现规范')
grid([['桌面端','正文居中，展开问答后在右侧并排显示。关闭面板时保留原阅读位置。'],['窄屏','卡片改为上下排列；问答独立展开，顶部保留主题与“返回原文”。'],['可读性','深蓝正文、青绿操作、暖色提示。状态配文字，不只靠颜色；图示有文字替代，展开与关闭支持键盘。'],['低负担','正文和出处不依赖 AI 加载。模型不可用时仍可阅读、查看依据和手写意见。']],[3.4,13.6],False,[pale,mint,pale,mint],10.5)
note('主题编号供检索与意见关联，页面上先显示问题。切换案例只是阅读操作，不记录为实验答案。')
page(3,'理论页样稿｜做对了就说明会了吗？','R02　作答来源与独立能力　 /　已知缺陷　 /　v0.1　 /　虚构案例，非个人记录')
para('两位同学交出了完全一样的解答。只看下面的两行，你能判断谁是独立完成的吗？',12,ink,True)
grid([['作答甲','作答乙'],['解方程：2x + 3 = 11\n2x = 8，所以 x = 4。','解方程：2x + 3 = 11\n2x = 8，所以 x = 4。']],[8.5,8.5],True,[ink,pale],11.5,145)
para('［展开：看看他们当时是怎样完成的］',11,teal,True,7,6)
grid([['甲 · 独立作答\n没有参考提示，自己完成了计算。','乙 · 照着答案写\n赶着交作业，照录了已有解答。']],[8.5,8.5],False,[mint],11,145)
h('展开后：同样的答案，不同的证据')
para('两份计算都正确。甲的记录支持“这次独立完成了这道题”；乙的记录只能说明写下了正确步骤。它既不能证明乙会做，也不能证明乙不会。')
box('如果作答条件未知呢？','就保留“未知”。不能用字迹、正确率或提交时间猜测谁照录了答案。一次独立成功也不足以证明以后都能做到。',warm)
h('继续探索　/　默认收起')
grid([['看理论','K 关注能否识别方法，A 关注在方法已知时的执行。一次照录无法分别检验这两个假设。'],['查依据','本地观察：现有题级字段不能直接确证独立完成。外部研究：Palazzo 等（2010），大学物理作业场景，不代表本校比例。'],['看反例','如果先独立完成了一半，后来才看答案，哪些步骤仍能单独评价？']],[3.3,13.7],False,[pale,mint,pale],10.5)
para('［为什么不能判断？］　［这会影响哪个模型？］　［我有不同情况］',11,teal,True,9)
note('前两个按钮打开问答并预填问题，成员点击发送后才请求 AI。最后一个打开意见草稿，不自动提交。')
page(4,'AI 问答｜帮助读懂，也允许反驳','问答面板跟随当前主题。成员可以追问、查依据或提出不同解释，不必先同意我们的理论。')
grid([['研究助手　　　当前主题：R02 作答来源与独立能力　·　v0.1'],['成员　/　那照着答案写，就能说明这个人一定不会吗？'],['研究助手　/　不能。\n照录告诉我们答案是怎么写下来的，却没有展示这个人能否独立做出来。一个会做但赶时间的同学，也可能写下同样的答案。'],['证据边界　/　这是一种反例，不是对某位同学的判断。\n查看依据：R02「作答来源」　·　V00「独立性」　·　关联 R05'],['［打开依据］　［继续问］　［整理为意见］']],[17],False,[ink,pale,mint,pale,teal],11,115)
h('回答需要遵守的四条规则')
grid([['01 先回答','先用两三句日常语言解决疑问，再按需展开术语或公式。'],['02 讲清依据','区分设计原则、本地观察、外部研究、候选假设、已知缺陷和开放问题。引用应能打开对应条目与版本。'],['03 允许未知','资料没有覆盖时明确说“现有材料无法回答”。遇到旧结论冲突，说明修订原因，不把旧版 84% 称为诊断准确率。'],['04 不替人定性','不猜测动机、不做个人诊断。成员质疑理论时保留原意，可帮忙找反例，不把质疑改写成支持。']],[3.8,13.2],False,[pale,mint,pale,mint],10.5,100)
h('发送前与异常状态')
para('首次提问前说明实际模型服务、发送内容、保留规则和查看权限。提示不要输入姓名、账号、原卷或他人信息。仅使用审核后的资料；不接入个人导出，不将普通聊天自动提交给研究组。')
box('回答暂不可用','保留当前输入，提供“重试”“返回原文”“自己写意见”。找不到出处时明确说明缺口，不生成虚构引用。',warm)
note('未提交给研究组不等于模型服务不留存。服务方及保留条款未确定前，不接入真实消息。')
page(5,'意见提交｜只发送本人确认的内容','研究入口收集质疑与线索，不要求成员先证明自己正确。AI 负责整理，成员决定发什么，研究组判断是否值得验证。')
box('提交路径','说出想法或直接写 → 编辑预览 → 核对接收方 → 点击“确认提交” → 获取回执')
h('成员看到的预览　/　示例')
grid([['字段','将发送给研究组的内容'],['主题与版本','R02 · 作答来源与独立能力 · v0.1（可修改）'],['我的意见 · 必填','我可能先自己做了一半，再看答案。整题都不算独立，会不会丢掉前半段有用的信息？'],['AI 建议 · 可删除','如果能确定参考答案的起点，是否可以只核验之前独立完成的步骤？'],['可选线索','构造两段式解答，对比从第二步开始获得提示的情况。'],['接收方与用途','社团研究组指定审核人。仅用于审阅问题，不公开原文，不作个人评价。']],[4.3,12.7],True,None,10.5,90)
para('［返回修改］　　　　　［取消，不发送］　　　　　［确认提交］',11,teal,True,7)
h('提交状态与异常')
para('聊天中的“可以”只触发预览。提交中禁用重复点击；后台确认收件才展示编号。明确失败时提示未送达，草稿留在当前页面。超时显示“送达待确认”，先按请求编号查状态，避免重复收件。')
h('怎样处理证据？')
para('可以只提交一句话，也可以补充脱敏情境、可复现的反例或公开文献题名、DOI。不设上传框，不附聊天全文，不强制联系方式。需要原卷的个案标记“材料不足”，另行安排自愿、本地核验。')
box('研究组收到后','指定审核人可合并已有意见、标记需澄清、转入待验证或记录暂不采纳的理由。只有经过人工审核和脱敏的问题才进入研究清单。收到意见不等于理论已被推翻或证实。',pale)
page(6,'从讨论稿到可上线版本','先让不熟悉项目的成员走读一遍，再决定界面和实现方式。下列事项是建议分工与验收条件，不代表已完成接入。')
h('上线前需要确认')
grid([['责任角色','交付或决定','未确认时'],['内容审核人','核准主题、例子、证据状态、出处与版本；标明过期观点。','只供内部审稿。'],['现有平台负责人','确认入口位置、可见人群、登录权限、模型服务和消息留存。','不发送真实消息。'],['研究组收件人','确定接收渠道、审核权限、处理时限、保存期限、删除及撤回办法。','关闭正式提交。'],['前端与服务端','保证预览与收件一致；意见与聊天分开；若传递身份，须预先展示。','只使用模拟数据。']],[4,8.7,4.3],True,None,10.5,100)
h('首版走读与验收清单')
for i,txt in enumerate(['从原网站进入 R02，能返回原站；不打开 AI 也能完整读懂案例。','新成员能指出一条可以确认的事实、一条不能确认的推断和依据所在。','AI 能解释“未证明独立完成”与“不会”的差别；无资料时明确拒绝推断。','编辑、删除 AI 建议后再提交，收件与最终预览一致；取消后没有送件。','断网、超时、重复点击都不会伪造成功或造成重复意见。','在手机和电脑上，主要文字与按钮可见，展开图示有文字解释，键盘可操作。'],1):
 para('%02d   '%i+txt,10.5,ink,False,0,5)
h('建议的首批内容')
para('先审 R02“做对了就说明会了吗？”，再扩展 R04–05“知道方法为什么做不出？”和 R12“为什么最后要少帮一点？”。新内容沿用案例、边界、出处、追问、意见五个部分。',10.5)
box('内容维护','研究组核实变更 → 标记日期与理由 → 同步更新理论页和 AI 引用。未经审核的意见、原始答卷和个人聊天均不进入知识库。')
note('编制依据：社团研究入口 v0.1 构想、研究现状总表、V00 数据可用性盘点、研究对照与阶段复盘。')
D.save(Path('社团研究入口-网站设计说明书-v0.1.docx'))
