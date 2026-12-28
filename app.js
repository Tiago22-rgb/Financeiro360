const SUPABASE_URL = "https://dgwrdcpypbatdwkvjpgp.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_otMJI5jpwtlTTL3dNAb2zA_S5tgAl8e";
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const $ = id => document.getElementById(id);
const brl = value => Number(value || 0).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const today = () => { const d=new Date(); return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10); };
const monthNow = () => today().slice(0,7);
let currentUser=null, household=null, transactions=[], authMode="login", toastTimer;

function toast(message){const el=$("toast");el.textContent=message;el.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove("show"),3200)}
function message(id,text,error=false){$(id).textContent=text;$(id).style.color=error?"#bd4747":"#167653"}
function showAuth(){ $("authView").classList.remove("hidden");$("appView").classList.add("hidden"); }
function showApp(){ $("authView").classList.add("hidden");$("appView").classList.remove("hidden"); }
function setAuthMode(mode){authMode=mode;$("authTitle").textContent=mode==="login"?"Entre na sua conta":"Crie sua conta";$("authSubtitle").textContent=mode==="login"?"Acesse seu espaço financeiro compartilhado.":"Cadastre-se para começar a organizar suas finanças.";$("authSubmit").textContent=mode==="login"?"Entrar":"Criar conta";$("authToggle").textContent=mode==="login"?"Ainda não tem conta? Criar cadastro":"Já tem conta? Entrar";$("authPassword").autocomplete=mode==="login"?"current-password":"new-password";message("authMessage","")}
$("authToggle").addEventListener("click",()=>setAuthMode(authMode==="login"?"signup":"login"));
$("authForm").addEventListener("submit",async e=>{e.preventDefault();const email=$("authEmail").value.trim(),password=$("authPassword").value;$("authSubmit").disabled=true;message("authMessage","Aguarde…");try{if(authMode==="login"){const {error}=await db.auth.signInWithPassword({email,password});if(error)throw error}else{const {data,error}=await db.auth.signUp({email,password});if(error)throw error;if(!data.session){message("authMessage","Cadastro criado. Confirme seu e-mail e depois entre na conta.");return}toast("Conta criada com sucesso.")}}catch(err){message("authMessage",friendlyError(err),true)}finally{$("authSubmit").disabled=false}});
function friendlyError(err){const m=err?.message||"Ocorreu um erro inesperado.";if(m.includes("Invalid login"))return"E-mail ou senha incorretos.";if(m.includes("already registered"))return"Este e-mail já possui cadastro.";if(m.includes("Email not confirmed"))return"Confirme seu e-mail antes de entrar.";return m}
$("signOut").addEventListener("click",async()=>{await db.auth.signOut();household=null;transactions=[];showAuth()});
db.auth.onAuthStateChange((_event,session)=>{currentUser=session?.user||null;if(currentUser){showApp();loadWorkspace()}else{showAuth()}});
async function boot(){const {data:{session}}=await db.auth.getSession();if(session?.user){currentUser=session.user;showApp();await loadWorkspace()}else showAuth()}
async function loadWorkspace(){if(!currentUser)return;$("userEmail").textContent=currentUser.email;$("avatar").textContent=(currentUser.email||"U")[0].toUpperCase();$("todayLabel").textContent=new Date().toLocaleDateString("pt-BR",{weekday:"long",day:"2-digit",month:"long"});$("monthTag").textContent=new Date().toLocaleDateString("pt-BR",{month:"long",year:"numeric"});$("filterMonth").value=monthNow();$("txDate").value=today();$("settingGoalDeadline").min=today();
try{const {data:members,error}=await db.from("household_members").select("household_id,role").eq("user_id",currentUser.id).limit(1);if(error)throw error;if(!members?.length){household=null;$("setupPanel").classList.remove("hidden");$("workspace").classList.add("hidden");$("transactionsPage").classList.add("hidden");$("settingsPage").classList.add("hidden");return}
const {data:h,error:he}=await db.from("households").select("*").eq("id",members[0].household_id).single();if(he)throw he;household=h;$("setupPanel").classList.add("hidden");$("workspace").classList.remove("hidden");$("householdNameView").textContent=h.name;$("settingHouseholdName").value=h.name;$("settingGoal").value=h.monthly_goal;$("settingGoalDeadline").value=h.goal_deadline||"";await loadTransactions()
}catch(err){toast(friendlyError(err))}}
$("householdForm").addEventListener("submit",async e=>{e.preventDefault();const name=$("householdName").value.trim();const submit=$("householdForm").querySelector('button[type="submit"]');if(submit)submit.disabled=true;try{const {error}=await db.rpc("create_household_with_owner",{p_name:name});if(error)throw error;toast("Espaço financeiro criado!");await loadWorkspace()}catch(err){toast(friendlyError(err))}finally{if(submit)submit.disabled=false}});
async function loadTransactions(){const {data,error}=await db.from("transactions").select("*").eq("household_id",household.id).order("transaction_date",{ascending:false}).order("created_at",{ascending:false});if(error)throw error;transactions=data||[];renderDashboard();renderHistory()}
function renderDashboard(){const month=monthNow(),items=transactions.filter(t=>t.transaction_date.slice(0,7)===month),income=items.filter(t=>t.type==="income").reduce((s,t)=>s+Number(t.amount),0),expense=items.filter(t=>t.type==="expense").reduce((s,t)=>s+Number(t.amount),0),goal=Number(household.monthly_goal||0),limit=Math.max(0,income-goal),available=limit-expense,deadline=household.goal_deadline||null,daysLeft=deadline?Math.max(0,Math.ceil((new Date(deadline+"T12:00:00")-new Date(today()+"T12:00:00"))/86400000)+1):0,dailyLimit=deadline&&daysLeft>0?Math.max(0,available)/daysLeft:0;
$("incomeTotal").textContent=brl(income);$("expenseTotal").textContent=brl(expense);$("balanceTotal").textContent=brl(income-expense);$("goalTotal").textContent=brl(goal);$("goalProgress").textContent=income?Math.max(0,Math.min(100,Math.round((goal/Math.max(income,1))*100)))+"% da receita atual":"Meta de economia mensal";$("spendLimit").textContent=brl(limit);$("spendAvailable").textContent=brl(available);const pct=limit>0?Math.min(100,Math.max(0,expense/limit*100)):0;$("budgetProgress").style.width=pct+"%";$("budgetCaption").textContent=deadline?(daysLeft>0?Math.round(pct)+"% do orçamento utilizado • "+brl(dailyLimit)+" por dia até "+new Date(deadline+"T12:00:00").toLocaleDateString("pt-BR"):"Prazo da meta encerrado."):(limit>0?Math.round(pct)+"% do orçamento utilizado":"Registre receitas para calcular o limite de despesas.");
const cats={};items.filter(t=>t.type==="expense").forEach(t=>cats[t.category]=(cats[t.category]||0)+Number(t.amount));const sorted=Object.entries(cats).sort((a,b)=>b[1]-a[1]);$("categories").innerHTML=sorted.length?sorted.map(([name,val])=>'<div class="category-item"><span>'+escapeHtml(name)+'</span><b>'+brl(val)+'</b><div class="cat-track"><i style="width:'+Math.round(val/expense*100)+'%"></i></div></div>').join(""):'<p class="empty">Sem despesas neste mês.</p>';
$("recentRows").innerHTML=items.length?items.slice(0,7).map(rowHtml).join(""):'<tr><td colspan="6" class="empty">Nenhum lançamento neste mês.</td></tr>';renderTrend();}
function renderTrend(){
  const host=$("trendChart");
  if(!host)return;
  const now=new Date();
  const months=[];
  for(let offset=5;offset>=0;offset--){
    const date=new Date(now.getFullYear(),now.getMonth()-offset,1);
    const key=date.getFullYear()+"-"+String(date.getMonth()+1).padStart(2,"0");
    const label=date.toLocaleDateString("pt-BR",{month:"short"}).replace(".","");
    const rows=transactions.filter(t=>String(t.transaction_date).startsWith(key));
    const income=rows.filter(t=>t.type==="income").reduce((sum,t)=>sum+Number(t.amount),0);
    const expense=rows.filter(t=>t.type==="expense").reduce((sum,t)=>sum+Number(t.amount),0);
    months.push({key,label,income,expense});
  }
  const max=Math.max(1,...months.flatMap(m=>[m.income,m.expense]));
  host.innerHTML=months.map(m=>{
    const inHeight=m.income?Math.max(3,m.income/max*100):0;
    const outHeight=m.expense?Math.max(3,m.expense/max*100):0;
    return '<div class="trend-column" title="'+escapeHtml(m.label)+'"><div class="trend-bars"><i class="trend-bar income-bar" style="height:'+inHeight+'%" title="Receitas: '+brl(m.income)+'"></i><i class="trend-bar expense-bar" style="height:'+outHeight+'%" title="Despesas: '+brl(m.expense)+'"></i></div><small>'+escapeHtml(m.label)+'</small></div>';
  }).join("");
}

function escapeHtml(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function rowHtml(t){const sign=t.type==="income"?"+":"−",cls=t.type==="income"?"amount-in":"amount-out";return '<tr><td><b>'+escapeHtml(t.description)+'</b></td><td>'+escapeHtml(t.category)+'</td><td>'+new Date(t.transaction_date+"T12:00:00").toLocaleDateString("pt-BR")+'</td><td>'+escapeHtml(t.owner_label)+'</td><td class="'+cls+'">'+sign+" "+brl(t.amount)+'</td><td><button class="table-action" data-edit="'+t.id+'">Editar</button><button class="table-action" data-delete="'+t.id+'">Excluir</button></td></tr>'}
function renderHistory(){const type=$("filterType").value,month=$("filterMonth").value;const filtered=transactions.filter(t=>(type==="all"||t.type===type)&&(!month||t.transaction_date.startsWith(month)));$("allRows").innerHTML=filtered.length?filtered.map(t=>'<tr><td><b>'+escapeHtml(t.description)+'</b></td><td>'+escapeHtml(t.category)+'</td><td>'+escapeHtml(t.payment_method)+'</td><td>'+new Date(t.transaction_date+"T12:00:00").toLocaleDateString("pt-BR")+'</td><td>'+escapeHtml(t.owner_label)+'</td><td class="'+(t.type==="income"?"amount-in":"amount-out")+'">'+(t.type==="income"?"+":"−")+" "+brl(t.amount)+'</td><td><button class="table-action" data-edit="'+t.id+'">Editar</button><button class="table-action" data-delete="'+t.id+'">Excluir</button></td></tr>').join(""):'<tr><td colspan="7" class="empty">Nenhuma movimentação encontrada.</td></tr>'}
function openTransaction(t=null){$("transactionForm").reset();$("transactionId").value=t?.id||"";$("transactionTitle").textContent=t?"Editar lançamento":"Novo lançamento";$("txType").value=t?.type||"expense";$("txAmount").value=t?.amount||"";$("txDescription").value=t?.description||"";$("txCategory").value=t?.category||"Alimentação";$("txPayment").value=t?.payment_method||"PIX";$("txDate").value=t?.transaction_date||today();$("txOwner").value=t?.owner_label||"Pessoa 1";$("txNote").value=t?.note||"";message("txMessage","");$("transactionDialog").showModal()}
["quickAdd","addFromHistory"].forEach(id=>$(id).addEventListener("click",()=>openTransaction()));
$("closeTransaction").onclick=$("cancelTransaction").onclick=()=>$("transactionDialog").close();
$("transactionForm").addEventListener("submit",async e=>{e.preventDefault();if(!household)return;const id=$("transactionId").value;const payload={household_id:household.id,user_id:currentUser.id,type:$("txType").value,amount:Number($("txAmount").value),description:$("txDescription").value.trim(),category:$("txCategory").value,payment_method:$("txPayment").value,transaction_date:$("txDate").value,owner_label:$("txOwner").value,note:$("txNote").value.trim()||null};try{const q=id?db.from("transactions").update(payload).eq("id",id).eq("household_id",household.id):db.from("transactions").insert(payload);const {error}=await q;if(error)throw error;$("transactionDialog").close();toast(id?"Lançamento atualizado.":"Lançamento salvo.");await loadTransactions()}catch(err){message("txMessage",friendlyError(err),true)}});
document.addEventListener("click",async e=>{const edit=e.target.closest("[data-edit]"),del=e.target.closest("[data-delete]"),goto=e.target.closest("[data-goto]");if(edit){const t=transactions.find(x=>x.id===edit.dataset.edit);if(t)openTransaction(t)}if(del){if(!confirm("Excluir este lançamento?"))return;const {error}=await db.from("transactions").delete().eq("id",del.dataset.delete).eq("household_id",household.id);if(error)toast(friendlyError(error));else{toast("Lançamento excluído.");await loadTransactions()}}if(goto)navigate(goto.dataset.goto)});
function navigate(page){document.querySelectorAll(".nav").forEach(n=>n.classList.toggle("active",n.dataset.page===page));$("workspace").classList.toggle("hidden",page!=="dashboard"||!household);$("transactionsPage").classList.toggle("hidden",page!=="transactions"||!household);$("settingsPage").classList.toggle("hidden",page!=="settings"||!household);$("pageTitle").textContent=page==="dashboard"?"Visão geral":page==="transactions"?"Movimentações":"Configurações"}
document.querySelectorAll(".nav").forEach(n=>n.addEventListener("click",()=>navigate(n.dataset.page)));$("filterType").addEventListener("change",renderHistory);$("filterMonth").addEventListener("change",renderHistory);
$("settingsForm").addEventListener("submit",async e=>{e.preventDefault();const name=$("settingHouseholdName").value.trim(),goal=Number($("settingGoal").value),deadline=$("settingGoalDeadline").value||null;if(deadline&&deadline<today()){toast("A data da meta precisa ser hoje ou uma data futura.");return}const {error}=await db.from("households").update({name,monthly_goal:goal,goal_deadline:deadline}).eq("id",household.id);if(error){toast(friendlyError(error));return}household.name=name;household.monthly_goal=goal;household.goal_deadline=deadline;$("householdNameView").textContent=name;renderDashboard();toast("Configurações salvas.")});
function openInvite(){$("inviteEmail").value="";message("inviteMessage","");$("inviteDialog").showModal()}$("inviteOpen").onclick=$("inviteOpen2").onclick=openInvite;$("closeInvite").onclick=$("cancelInvite").onclick=()=>$("inviteDialog").close();
$("inviteForm").addEventListener("submit",async e=>{e.preventDefault();const email=$("inviteEmail").value.trim();try{const {error}=await db.rpc("invite_household_member",{p_household_id:household.id,p_email:email});if(error)throw error;$("inviteDialog").close();toast("Pessoa adicionada ao espaço compartilhado.")}catch(err){message("inviteMessage",friendlyError(err),true)}});

$("telegramLinkButton").addEventListener("click",async()=>{
  const button=$("telegramLinkButton"),output=$("telegramLinkCode");
  button.disabled=true;output.textContent="Gerando código…";
  try{
    const values=new Uint32Array(1);crypto.getRandomValues(values);
    const code=String(100000+(values[0]%900000));
    const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(code));
    const codeHash=Array.from(new Uint8Array(digest)).map(b=>b.toString(16).padStart(2,"0")).join("");
    await db.from("telegram_link_codes").delete().eq("user_id",currentUser.id);
    const {error}=await db.from("telegram_link_codes").insert({user_id:currentUser.id,code_hash:codeHash});
    if(error)throw error;
    output.textContent=code+" — válido por 15 minutos. Envie ao bot: /link "+code;
    toast("Código de vinculação gerado.");
  }catch(err){output.textContent=friendlyError(err);toast(friendlyError(err))}
  finally{button.disabled=false}
});

boot();
