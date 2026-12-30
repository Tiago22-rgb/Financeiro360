const SUPABASE_URL = "https://dgwrdcpypbatdwkvjpgp.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_otMJI5jpwtlTTL3dNAb2zA_S5tgAl8e";
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const ANALYTICS_CONSENT_KEY = "f360_analytics_consent_v1";
function analyticsConsent(){try{return localStorage.getItem(ANALYTICS_CONSENT_KEY)}catch(_){return null}}
function track(eventName, properties={}){
 if(analyticsConsent()!=="accepted"||!window.posthog||typeof window.posthog.capture!=="function")return;
 try{window.posthog.capture(eventName,properties)}catch(_){}
}
function setupAnalyticsConsent(){
 const banner=document.getElementById("analyticsConsent");
 if(!banner)return;
 const choice=analyticsConsent();
 if(choice==="accepted"){
  window.posthog?.opt_in_capturing?.();
  track("f360_page_view",{view:"public"});
  return;
 }
 if(choice==="declined"){window.posthog?.opt_out_capturing?.();return}
 banner.classList.remove("hidden");
 document.getElementById("analyticsAccept")?.addEventListener("click",()=>{
  try{localStorage.setItem(ANALYTICS_CONSENT_KEY,"accepted")}catch(_){}
  window.posthog?.opt_in_capturing?.();
  banner.classList.add("hidden");
  track("f360_analytics_consent",{choice:"accepted"});
  track("f360_page_view",{view:"public"});
 });
 document.getElementById("analyticsDecline")?.addEventListener("click",()=>{
  try{localStorage.setItem(ANALYTICS_CONSENT_KEY,"declined")}catch(_){}
  window.posthog?.opt_out_capturing?.();
  banner.classList.add("hidden");
 });
}
const $ = id => document.getElementById(id);
const brl = value => Number(value || 0).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const today = () => { const d=new Date(); return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10); };
const monthNow = () => today().slice(0,7);
let currentUser=null, currentSubscription=null, household=null, householdRole=null, transactions=[], incomeProfile=null, investmentPositions=[], investmentPreferences=null, authMode="login", toastTimer, aiMessages=[], aiGoalPlan=null, actionPlans=[];

function toast(message){const el=$("toast");el.textContent=message;el.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove("show"),3200)}
function message(id,text,error=false){$(id).textContent=text;$(id).style.color=error?"#bd4747":"#167653"}
function showAuth(){ $("authView").classList.remove("hidden");$("appView").classList.add("hidden"); }
function showApp(){ $("authView").classList.add("hidden");$("appView").classList.remove("hidden");track("f360_area_viewed",{area:"app"}); }
let billingCycle="monthly";
function showBetaPending(){$("authView").classList.add("hidden");$("appView").classList.add("hidden");$("betaPendingView").classList.remove("hidden")}
async function routeAuthenticatedUser(user){
 if(!user)return showAuth();
 $("betaPendingView").classList.add("hidden");
 const {data:membership,error:membershipError}=await db.from("household_members").select("household_id").eq("user_id",user.id).eq("role","member").limit(1).maybeSingle();
 if(membershipError){showAuth();message("authMessage","Não foi possível validar seu convite. Tente novamente.",true);return}
 if(membership){showApp();await loadAdminBillingPanel();await loadPricingCards();await loadWorkspace();return}
 const {data:access,error}=await db.from("account_access").select("beta_status").eq("user_id",user.id).maybeSingle();
 if(error){showAuth();message("authMessage","Não foi possível validar seu acesso. Tente novamente.",true);return}
 if(!access||access.beta_status!=="approved"){
  await db.from("beta_access_requests").upsert({user_id:user.id,email:user.email||"",motivation:"Solicitação automática de acesso ao beta."},{onConflict:"user_id",ignoreDuplicates:true});
  showBetaPending();return;
 }
 showApp();await loadAdminBillingPanel();await loadPricingCards();await loadWorkspace();
}
async function loadAdminBillingPanel(){
 const panel=$("adminBillingPanel");if(!panel||!currentUser)return;
 const {data,error}=await db.from("account_access").select("account_role,beta_status").eq("user_id",currentUser.id).maybeSingle();
 if(!error&&data?.account_role==="admin"&&data?.beta_status==="approved")panel.classList.remove("hidden");
}
$("createMercadoPagoPlans")?.addEventListener("click",async()=>{
 const button=$("createMercadoPagoPlans"),status=$("mercadoPagoPlansStatus");
 button.disabled=true;button.textContent="Criando planos…";status.textContent="Conectando ao Mercado Pago em ambiente de teste.";
 try{
  const {data,error}=await db.functions.invoke("mercadopago-billing",{body:{}});
  if(error)throw error;
  if(!data?.success)throw new Error(data?.error||"Não foi possível criar os planos.");
  status.textContent="Planos de teste criados e vinculados: "+(data.plans||[]).map(p=>p.plan_code.toUpperCase()+" (mensal: "+(p.created_monthly?"criado":"já existia")+", anual: "+(p.created_annual?"criado":"já existia")+")").join(" · ");
  button.textContent="Planos de teste configurados";
 }catch(err){
  let detail=err?.message||"Falha ao criar planos.";
  try{const payload=await err?.context?.clone?.().json();if(payload?.error)detail=payload.error}catch(_){}
  status.textContent="Não foi possível concluir: "+detail;button.textContent="Tentar novamente";button.disabled=false;
 }
});
$("reconcileMercadoPagoSubscription")?.addEventListener("click",async()=>{
 const button=$("reconcileMercadoPagoSubscription"),status=$("mercadoPagoReconcileStatus");
 button.disabled=true;button.textContent="Consultando Mercado Pago…";status.textContent="Verificando a assinatura já existente. Nenhuma cobrança será criada.";
 try{
  const {data,error}=await db.functions.invoke("billing-reconcile",{body:{}});
  if(error)throw error;
  if(!data?.success)throw new Error(data?.error||"Não foi possível consultar a assinatura.");
  const labels={authorized:"autorizada",pending:"pendente",paused:"pausada",cancelled:"cancelada"};
  status.textContent="Mercado Pago: "+(labels[data.subscription_status]||data.subscription_status)+". Financeiro360: "+data.financeiro360_status+". "+(data.updated?"Status sincronizado com sucesso.":"Ainda não há autorização confirmada; nenhum acesso pago foi liberado.");
  await loadPricingCards();
  button.textContent=data.updated?"Assinatura verificada":"Consultar novamente";
 }catch(err){
  let detail=err?.message||"Falha ao consultar assinatura.";
  try{const payload=await err?.context?.clone?.().json();if(payload?.error)detail=payload.error}catch(_){}
  status.textContent="Não foi possível sincronizar: "+detail;button.textContent="Tentar novamente";
 }finally{button.disabled=false}
});
async function loadPricingCards(){
 const hosts=[$("pricingCards"),$("accountPricingCards")].filter(Boolean);if(!hosts.length)return;
 const {data,error}=await db.from("plan_catalog").select("plan_code,display_name,monthly_price,annual_price,features").eq("is_public",true).order("monthly_price");
 if(error||!data?.length)return;
 let current=null;
 if(currentUser){const result=await db.from("user_subscriptions").select("plan_code,billing_cycle,status,provider,current_period_end").eq("user_id",currentUser.id).maybeSingle();current=result.data||null;currentSubscription=current;}
 const status=$("accountSubscriptionStatus");
 if(status)status.textContent=current?("Plano atual: "+String(current.plan_code).toUpperCase()+" · "+(current.status==="active"?"Assinatura ativa":current.status==="incomplete"?"Aguardando confirmação no checkout":current.status==="past_due"?"Pagamento pendente":current.status==="canceled"?"Assinatura cancelada":"Acesso beta")):"Nenhuma assinatura encontrada.";
 for(const host of hosts){
  host.replaceChildren();
  for(const plan of data){
   const card=document.createElement("article");card.className="pricing-card"+(plan.plan_code==="plus"?" featured":"");
   const tag=document.createElement("span");tag.className="eyebrow";tag.textContent=plan.plan_code==="plus"?"MAIS COMPLETO":plan.plan_code==="family"?"CASAIS E FAMÍLIAS":"PARA COMEÇAR";
   const title=document.createElement("h3");title.textContent=plan.display_name;
   const amount=Number(billingCycle==="annual"?plan.annual_price:plan.monthly_price);
   const price=document.createElement("strong");price.textContent=amount===0?"Grátis":brl(amount)+(billingCycle==="annual"?" /ano":" /mês");
   const desc=document.createElement("p");desc.textContent=(Array.isArray(plan.features)?plan.features:[]).slice(0,3).join(" · ");
   const note=document.createElement("small");
   const isCurrent=current?.plan_code===plan.plan_code&&current?.status==="active";
   note.textContent=isCurrent?"Seu plano atual":plan.plan_code==="free"?"Acesso gratuito":"Checkout seguro pelo Mercado Pago (teste).";
   const action=document.createElement("button");action.type="button";action.className=plan.plan_code==="plus"?"primary":"ghost";
   if(plan.plan_code==="free"){action.textContent=current?.plan_code==="free"?"Plano gratuito":"Plano Free";action.disabled=true;}
   else if(isCurrent){action.textContent="Plano atual";action.disabled=true;}
   else{action.textContent="Assinar "+(plan.plan_code==="plus"?"Plus":"Family");action.dataset.checkoutPlan=plan.plan_code;action.dataset.checkoutCycle=billingCycle;}
   card.append(tag,title,price,desc,note,action);host.appendChild(card);
  }
 }
}
document.querySelectorAll("[data-billing]").forEach(button=>button.addEventListener("click",()=>{billingCycle=button.dataset.billing;document.querySelectorAll("[data-billing]").forEach(b=>b.classList.toggle("active",b===button));loadPricingCards()}));
document.addEventListener("click",event=>{const nav=event.target.closest(".nav[data-page]");if(nav)track("f360_feature_opened",{feature:nav.dataset.page})});
document.addEventListener("click",async(event)=>{
 const button=event.target.closest("[data-checkout-plan]");if(!button)return;
 if(!currentUser){message("authMessage","Entre na sua conta para contratar um plano.",true);return;}
 button.disabled=true;const original=button.textContent;button.textContent="Preparando checkout…";track("f360_checkout_started",{plan:button.dataset.checkoutPlan,cycle:button.dataset.checkoutCycle});
 try{
  const {data,error}=await db.functions.invoke("billing-checkout",{body:{plan_code:button.dataset.checkoutPlan,billing_cycle:button.dataset.checkoutCycle}});
  if(error)throw error;if(!data?.init_point)throw new Error(data?.error||"O Mercado Pago não retornou o link de checkout.");
  track("f360_checkout_redirected",{plan:button.dataset.checkoutPlan,cycle:button.dataset.checkoutCycle});window.location.assign(data.init_point);
 }catch(err){track("f360_checkout_error",{stage:"checkout_init"});const msg=err?.context?.error||err?.message||"Não foi possível iniciar o checkout.";const status=$("accountSubscriptionStatus");if(status)status.textContent=msg;button.disabled=false;button.textContent=original;}
});
$("betaRefresh").addEventListener("click",()=>routeAuthenticatedUser(currentUser));
$("betaSignOut").addEventListener("click",async()=>{await db.auth.signOut();currentUser=null;showAuth()});

function setAuthMode(mode){authMode=mode;const signup=mode==="signup";$("authTitle").textContent=signup?"Crie sua conta":"Entre na sua conta";$("authSubtitle").textContent=signup?"Informe seu nome e seus dados para começar.":"Acesse seu espaço financeiro compartilhado.";$("authSubmit").textContent=signup?"Criar conta":"Entrar";$("authToggle").textContent=signup?"Já tem conta? Entrar":"Ainda não tem conta? Criar cadastro";$("authPassword").autocomplete=signup?"new-password":"current-password";$("authNameLabel").classList.toggle("hidden",!signup);$("authName").required=signup;if(!signup)$("authName").value="";message("authMessage","");if($("passkeySignIn"))$("passkeySignIn").hidden=signup}
$("authToggle").addEventListener("click",()=>setAuthMode(authMode==="login"?"signup":"login"));
function passkeySupported(){return window.isSecureContext&&!!window.PublicKeyCredential&&typeof db.auth.signInWithPasskey==="function"}
function passkeyError(err){const raw=err?.message||err?.code||"Não foi possível concluir a autenticação.";if(/cancel|abort|notallowed/i.test(raw))return"A autenticação foi cancelada. Você pode tentar novamente ou entrar com e-mail e senha.";if(/passkey_disabled/i.test(raw))return"As chaves de acesso ainda não foram ativadas no servidor.";if(/not supported|unsupported/i.test(raw))return"Este navegador ou aparelho não oferece suporte a chaves de acesso.";if(/email_not_confirmed/i.test(raw))return"Confirme seu e-mail antes de cadastrar uma chave de acesso.";return raw}
const passkeySignIn=$("passkeySignIn");
if(!passkeySupported()){passkeySignIn.disabled=true;passkeySignIn.title="Use um navegador compatível em uma conexão segura."}
passkeySignIn.addEventListener("click",async()=>{if(!passkeySupported()){message("authMessage","A biometria/chave de acesso não está disponível neste navegador. Entre com e-mail e senha.",true);return}passkeySignIn.disabled=true;message("authMessage","Aguardando confirmação no seu aparelho…");try{const {error}=await db.auth.signInWithPasskey();if(error)throw error}catch(err){message("authMessage",passkeyError(err),true)}finally{passkeySignIn.disabled=false}});
async function enrollPasskey(buttonId,statusId){const button=$(buttonId);button.disabled=true;message(statusId,"Preparando cadastro seguro…");try{if(typeof db.auth.registerPasskey!=="function")throw new Error("Este navegador ainda não oferece suporte a chaves de acesso.");const {data,error}=await db.auth.registerPasskey();if(error)throw error;message(statusId,"Acesso por biometria ativado"+(data?.friendly_name?" em "+data.friendly_name:"")+". Nas próximas visitas, use o botão de entrada rápida.");button.textContent="Chave de acesso ativada";await loadPasskeys()}catch(err){message(statusId,passkeyError(err),true)}finally{button.disabled=false}}
$("registerPasskey").addEventListener("click",()=>enrollPasskey("registerPasskey","passkeySettingsMessage"));
$("registerPasskeySetup").addEventListener("click",()=>enrollPasskey("registerPasskeySetup","passkeySetupMessage"));

async function loadPasskeys(){
 const host=$("passkeyList");if(!host)return;
 host.replaceChildren();const loading=document.createElement("p");loading.className="muted small";loading.textContent="Buscando dispositivos cadastrados…";host.appendChild(loading);
 try{
  if(!db.auth.passkey||typeof db.auth.passkey.list!=="function")throw new Error("Gerenciamento de chaves indisponível neste cliente.");
  const {data,error}=await db.auth.passkey.list();if(error)throw error;
  const items=Array.isArray(data)?data:(Array.isArray(data?.passkeys)?data.passkeys:[]);
  host.replaceChildren();
  if(!items.length){const empty=document.createElement("p");empty.className="empty";empty.textContent="Nenhuma chave de acesso cadastrada nesta conta.";host.appendChild(empty);return}
  for(const item of items){
   const card=document.createElement("article");card.className="passkey-device";
   const icon=document.createElement("div");icon.className="passkey-device-icon";icon.textContent="⌑";
   const info=document.createElement("div");info.className="passkey-device-info";
   const name=document.createElement("b");name.textContent=item.friendly_name||"Chave de acesso";
   const meta=document.createElement("small");
   const created=item.created_at?new Date(item.created_at).toLocaleDateString("pt-BR"):"Data não informada";
   const used=item.last_used_at?new Date(item.last_used_at).toLocaleDateString("pt-BR"):"Ainda não utilizada";
   meta.textContent="Cadastrada em "+created+" · Último uso: "+used;info.append(name,meta);
   const actions=document.createElement("div");actions.className="passkey-device-actions";
   const rename=document.createElement("button");rename.type="button";rename.className="ghost";rename.textContent="Renomear";rename.dataset.passkeyRename=item.id;
   const remove=document.createElement("button");remove.type="button";remove.className="danger-ghost";remove.textContent="Excluir";remove.dataset.passkeyDelete=item.id;
   actions.append(rename,remove);card.append(icon,info,actions);host.appendChild(card);
  }
 }catch(err){host.replaceChildren();const error=document.createElement("p");error.className="notice error";error.textContent="Não foi possível carregar as chaves: "+passkeyError(err);host.appendChild(error)}
}
$("passkeyList").addEventListener("click",async e=>{
 const rename=e.target.closest("[data-passkey-rename]"),remove=e.target.closest("[data-passkey-delete]");
 if(rename){
  const current=rename.closest(".passkey-device")?.querySelector(".passkey-device-info b")?.textContent||"";
  const friendlyName=prompt("Nome para identificar este aparelho:",current);if(friendlyName===null)return;
  const clean=friendlyName.trim();if(!clean){toast("Informe um nome para o aparelho.");return}if(clean.length>120){toast("O nome deve ter até 120 caracteres.");return}
  rename.disabled=true;
  try{const {error}=await db.auth.passkey.update({passkeyId:rename.dataset.passkeyRename,friendlyName:clean});if(error)throw error;toast("Dispositivo renomeado.");await loadPasskeys()}
  catch(err){toast(passkeyError(err));rename.disabled=false}
 }
 if(remove){
  const card=remove.closest(".passkey-device"),name=card?.querySelector(".passkey-device-info b")?.textContent||"este dispositivo";
  if(!confirm("Excluir a chave de acesso de "+name+"? Esse aparelho não poderá mais entrar com esta chave. Você ainda poderá usar sua senha ou outra chave cadastrada."))return;
  remove.disabled=true;
  try{const {error}=await db.auth.passkey.delete({passkeyId:remove.dataset.passkeyDelete});if(error)throw error;toast("Chave de acesso excluída.");await loadPasskeys()}
  catch(err){toast(passkeyError(err));remove.disabled=false}
 }
});
$("refreshPasskeys").addEventListener("click",loadPasskeys);


$("authForm").addEventListener("submit",async e=>{e.preventDefault();const email=$("authEmail").value.trim(),password=$("authPassword").value,name=$("authName").value.trim();if(authMode==="signup"&&!name){message("authMessage","Informe seu nome completo para continuar.",true);$("authName").focus();return}$("authSubmit").disabled=true;message("authMessage","Aguarde…");try{if(authMode==="login"){const {error}=await db.auth.signInWithPassword({email,password});if(error)throw error;track("f360_login_completed",{method:"password"})}else{const {data,error}=await db.auth.signUp({email,password,options:{data:{full_name:name}}});if(error)throw error;track("f360_signup_completed",{method:"password"});if(!data.session){message("authMessage","Cadastro criado. Confirme seu e-mail e depois entre na conta.");return}toast("Conta criada com sucesso.")}}catch(err){message("authMessage",friendlyError(err),true)}finally{$("authSubmit").disabled=false}});
function friendlyError(err){const m=err?.message||"Ocorreu um erro inesperado.";if(m.includes("Invalid login"))return"E-mail ou senha incorretos.";if(m.includes("already registered"))return"Este e-mail já possui cadastro.";if(m.includes("Email not confirmed"))return"Confirme seu e-mail antes de entrar.";return m}
$("signOut").addEventListener("click",async()=>{await db.auth.signOut();household=null;transactions=[];showAuth()});
db.auth.onAuthStateChange((_event,session)=>{currentUser=session?.user||null;if(currentUser){setTimeout(()=>routeAuthenticatedUser(currentUser),0)}else{$("betaPendingView").classList.add("hidden");showAuth()}});
async function boot(){loadPricingCards();const {data:{session}}=await db.auth.getSession();if(session?.user){currentUser=session.user;await routeAuthenticatedUser(currentUser)}else showAuth()}
async function loadWorkspace(){if(!currentUser)return;const displayName=String(currentUser.user_metadata?.full_name||currentUser.user_metadata?.name||currentUser.email?.split("@")[0]||"");const firstName=displayName.trim().split(/\s+/)[0]||"";$("welcomeGreeting").textContent=firstName?"Bem-vindo(a), "+firstName+"!":"Bem-vindo(a)!";$("userEmail").textContent=currentUser.email;$("avatar").textContent=(firstName[0]||currentUser.email||"U").toUpperCase();$("todayLabel").textContent=new Date().toLocaleDateString("pt-BR",{weekday:"long",day:"2-digit",month:"long"});$("monthTag").textContent=new Date().toLocaleDateString("pt-BR",{month:"long",year:"numeric"});$("filterMonth").value=monthNow();$("txDate").value=today();$("settingGoalDeadline").min=today();
try{const {data:members,error}=await db.from("household_members").select("household_id,role").eq("user_id",currentUser.id).limit(1);if(error)throw error;if(!members?.length){household=null;householdRole=null;$("setupPanel").classList.remove("hidden");$("workspace").classList.add("hidden");$("transactionsPage").classList.add("hidden");$("settingsPage").classList.add("hidden");$("aiPage").classList.add("hidden");return}
const {data:h,error:he}=await db.from("households").select("*").eq("id",members[0].household_id).single();if(he)throw he;household=h;householdRole=members[0].role;await loadHouseholdMembers();$("setupPanel").classList.add("hidden");$("workspace").classList.remove("hidden");$("householdNameView").textContent=h.name;$("settingHouseholdName").value=h.name;$("settingGoal").value=h.target_amount??"";$("settingGoalDeadline").value=h.goal_deadline||"";const {data:profile,error:profileError}=await db.from("income_profiles").select("monthly_net_income,payday,saving_percentage").eq("household_id",h.id).eq("user_id",currentUser.id).maybeSingle();if(profileError)throw profileError;incomeProfile=profile||{monthly_net_income:0,payday:null,saving_percentage:20};$("settingNetIncome").value=incomeProfile.monthly_net_income||"";$("settingPayday").value=incomeProfile.payday||"";$("settingSavingPercent").value=incomeProfile.saving_percentage??20;await loadTransactions();await loadInvestments();await loadAiConsent();await loadActionPlans();renderScenarioSimulator()
}catch(err){toast(friendlyError(err))}}
$("householdForm").addEventListener("submit",async e=>{e.preventDefault();const name=$("householdName").value.trim();const submit=$("householdForm").querySelector('button[type="submit"]');if(submit)submit.disabled=true;try{const {error}=await db.rpc("create_household_with_owner",{p_name:name});if(error)throw error;toast("Espaço financeiro criado!");await loadWorkspace()}catch(err){toast(friendlyError(err))}finally{if(submit)submit.disabled=false}});
async function loadTransactions(){const {data,error}=await db.from("transactions").select("*").eq("household_id",household.id).order("transaction_date",{ascending:false}).order("created_at",{ascending:false});if(error)throw error;transactions=data||[];renderDashboard();renderHistory()}
function renderDashboard(){const month=monthNow(),items=transactions.filter(t=>t.transaction_date.slice(0,7)===month),income=items.filter(t=>t.type==="income").reduce((s,t)=>s+Number(t.amount),0),expense=items.filter(t=>t.type==="expense").reduce((s,t)=>s+Number(t.amount),0),goal=Number(household.target_amount||0),deadline=household.goal_deadline||null,allIncome=transactions.filter(t=>t.type==="income").reduce((s,t)=>s+Number(t.amount),0),allExpense=transactions.filter(t=>t.type==="expense").reduce((s,t)=>s+Number(t.amount),0),accumulated=Math.max(0,allIncome-allExpense),remaining=Math.max(0,goal-accumulated),daysLeft=deadline?Math.max(0,Math.ceil((new Date(deadline+"T12:00:00")-new Date(today()+"T12:00:00"))/86400000)+1):0,monthsLeft=deadline?Math.max(0,(new Date(deadline+"T12:00:00").getFullYear()-new Date(today()+"T12:00:00").getFullYear())*12+new Date(deadline+"T12:00:00").getMonth()-new Date(today()+"T12:00:00").getMonth()+1):0,requiredMonthly=monthsLeft>0?remaining/monthsLeft:0,salary=Number(incomeProfile?.monthly_net_income||0),extra=items.filter(t=>t.type==="income"&&t.category==="Renda extra").reduce((s,t)=>s+Number(t.amount),0),plannedIncome=salary+extra,chosenPct=Number(incomeProfile?.saving_percentage??20),chosenAmount=plannedIncome*chosenPct/100,recommendedPct=plannedIncome>0?requiredMonthly/plannedIncome*100:0,planPct=goal>0?Math.min(100,accumulated/goal*100):0,limit=Math.max(0,plannedIncome-requiredMonthly),available=limit-expense,dailyLimit=daysLeft>0?Math.max(0,available)/daysLeft:0;$("plannerIncome").textContent=brl(plannedIncome);$("plannerChosen").textContent=brl(chosenAmount)+" ("+chosenPct.toLocaleString("pt-BR")+"%)";$("plannerRecommended").textContent=deadline?brl(requiredMonthly)+"/mês":"Defina o prazo";$("plannerProgress").style.width=Math.max(0,Math.min(100,planPct))+"%";$("plannerBadge").textContent=!goal?"Defina sua meta":!deadline?"Defina o prazo":remaining<=0?"Meta alcançada":chosenAmount>=requiredMonthly?"Plano compatível":"Ajuste necessário";$("plannerStatus").textContent=!goal?"Informe o valor total que deseja juntar nas configurações.":!deadline?"Escolha uma data final para calcular quanto precisa guardar por mês.":remaining<=0?"Parabéns! Sua meta total já foi alcançada.":salary<=0?"Cadastre seu salário líquido. O sistema calculará a porcentagem necessária para alcançar "+brl(goal)+" até "+new Date(deadline+"T12:00:00").toLocaleDateString("pt-BR")+".":chosenAmount>=requiredMonthly?"Seu plano está compatível: faltam "+brl(remaining)+" e você precisa guardar "+brl(requiredMonthly)+" por mês até o prazo.":"Com sua escolha de "+chosenPct.toLocaleString("pt-BR")+"%, você guardaria "+brl(chosenAmount)+" por mês, mas precisa de "+brl(requiredMonthly)+". Para cumprir o prazo, considere "+recommendedPct.toLocaleString("pt-BR",{maximumFractionDigits:1})+"% da renda. Sua escolha atual levaria aproximadamente "+Math.ceil(remaining/Math.max(1,chosenAmount))+" meses.";
$("incomeTotal").textContent=brl(income);$("expenseTotal").textContent=brl(expense);$("balanceTotal").textContent=brl(income-expense);$("goalTotal").textContent=brl(goal);$("goalProgress").textContent=goal?brl(accumulated)+" acumulados • "+Math.round(planPct)+"% da meta total":"Defina sua meta total";$("spendLimit").textContent=brl(limit);$("spendAvailable").textContent=brl(available);const pct=limit>0?Math.min(100,Math.max(0,expense/limit*100)):0;$("budgetProgress").style.width=pct+"%";$("budgetCaption").textContent=deadline?(daysLeft>0?Math.round(pct)+"% do orçamento utilizado • "+brl(dailyLimit)+" por dia até "+new Date(deadline+"T12:00:00").toLocaleDateString("pt-BR"):"Prazo da meta encerrado."):(limit>0?Math.round(pct)+"% do orçamento utilizado":"Registre receitas para calcular o limite de despesas.");
const cats={};items.filter(t=>t.type==="expense").forEach(t=>cats[t.category]=(cats[t.category]||0)+Number(t.amount));const sorted=Object.entries(cats).sort((a,b)=>b[1]-a[1]);$("categories").innerHTML=sorted.length?sorted.map(([name,val])=>'<div class="category-item"><span>'+escapeHtml(name)+'</span><b>'+brl(val)+'</b><div class="cat-track"><i style="width:'+Math.round(val/expense*100)+'%"></i></div></div>').join(""):'<p class="empty">Sem despesas neste mês.</p>';
$("recentRows").innerHTML=items.length?items.slice(0,7).map(rowHtml).join(""):'<tr><td colspan="6" class="empty">Nenhum lançamento neste mês.</td></tr>';renderTrend();renderInsights();renderRadar360();renderBehavior360();}


function renderRadar360(){
 const host=$("radar360");if(!host||!household)return;
 const now=new Date(),month=monthNow(),daysInMonth=new Date(now.getFullYear(),now.getMonth()+1,0).getDate(),elapsed=Math.max(1,now.getDate()),daysLeft=Math.max(0,daysInMonth-now.getDate());
 const current=transactions.filter(t=>String(t.transaction_date).startsWith(month));
 const previousDate=new Date(now.getFullYear(),now.getMonth()-1,1),previousKey=previousDate.getFullYear()+"-"+String(previousDate.getMonth()+1).padStart(2,"0");
 const previous=transactions.filter(t=>String(t.transaction_date).startsWith(previousKey));
 const sum=(rows,type)=>rows.filter(t=>t.type===type).reduce((v,t)=>v+Number(t.amount||0),0);
 const spent=sum(current,"expense"),salary=Number(incomeProfile?.monthly_net_income||0),extra=current.filter(t=>t.type==="income"&&t.category==="Renda extra").reduce((v,t)=>v+Number(t.amount||0),0);
 const plannedIncome=salary+extra,forecast=spent>0?spent/elapsed*daysInMonth:0,required=Number(household.monthly_goal||0),savingPct=Number(incomeProfile?.saving_percentage??20),chosen=plannedIncome*savingPct/100;
 const spendLimit=plannedIncome>0?Math.max(0,plannedIncome-(required>0?required:chosen)):0,projected=plannedIncome-forecast;
 const budgetRatio=spendLimit>0?forecast/spendLimit:null;
 const flowPoints=plannedIncome>0?(projected>=plannedIncome*.2?25:projected>=0?18:4):10;
 const budgetPoints=budgetRatio===null?10:budgetRatio<=.8?25:budgetRatio<=1?18:budgetRatio<=1.1?8:0;
 const goalPoints=required>0?(chosen>=required?25:chosen>0?12:4):10;
 const dataPoints=current.length>=8?25:current.length>=4?18:current.length>0?10:0;
 const score=flowPoints+budgetPoints+goalPoints+dataPoints;
 const status=score>=80?"Ritmo saudável":score>=60?"Ajustes pontuais":score>=40?"Atenção ao fluxo":"Ação necessária";
 const scoreColor=score>=80?"good":score>=60?"steady":"alert";
 const oldCats={};previous.filter(t=>t.type==="expense").forEach(t=>oldCats[t.category]=(oldCats[t.category]||0)+Number(t.amount||0));
 const cats={};current.filter(t=>t.type==="expense").forEach(t=>cats[t.category]=(cats[t.category]||0)+Number(t.amount||0));
 const jump=Object.entries(cats).map(([name,value])=>({name,value,old:oldCats[name]||0})).filter(x=>x.old>0&&x.value>x.old*1.25&&x.value-x.old>50).sort((a,b)=>(b.value-b.old)-(a.value-a.old))[0];
 const actions=[];
 if(salary<=0)actions.push("Cadastre sua renda líquida mensal para o Radar calcular o limite seguro de despesas e a previsão do fechamento.");
 if(spendLimit>0&&forecast>spendLimit)actions.push("No ritmo atual, as despesas podem superar o limite planejado em "+brl(forecast-spendLimit)+". Priorize apenas gastos essenciais até o próximo ciclo.");
 else if(spendLimit>0&&daysLeft>0)actions.push("Seu limite restante estimado é "+brl(Math.max(0,spendLimit-spent))+" — cerca de "+brl(Math.max(0,spendLimit-spent)/daysLeft)+" por dia até o fim do mês.");
 if(jump)actions.push("A categoria "+jump.name+" está "+Math.round((jump.value/jump.old-1)*100)+"% acima do mês anterior. Vale revisar os próximos gastos nela.");
 if(required>0&&plannedIncome>0&&chosen<required)actions.push("Sua economia configurada ("+brl(chosen)+") está abaixo do necessário para a meta ("+brl(required)+"/mês).");
 if(!current.length)actions.push("Registre suas primeiras movimentações para ativar previsões e alertas com base nos seus dados.");
 if(!actions.length)actions.push("Mantenha os lançamentos atualizados. O Radar recalcula o cenário sempre que uma movimentação é registrada.");
 const pillars=[{name:"Fluxo projetado",points:flowPoints},{name:"Controle de despesas",points:budgetPoints},{name:"Ritmo da meta",points:goalPoints},{name:"Base de dados",points:dataPoints}];
 const confidence=current.length>=8?"Base consistente":current.length>=4?"Base parcial":"Base inicial";
 const forecastNote=salary>0?"Considera renda líquida cadastrada e o ritmo de despesas até hoje.":"Cadastre sua renda líquida para habilitar a previsão do saldo final.";
 host.innerHTML='<div class="radar-layout"><div class="radar-score '+scoreColor+'"><span class="eyebrow">ÍNDICE FINANCEIRO 360°</span><div class="radar-score-line"><strong>'+score+'</strong><span>/100</span></div><div class="radar-meter"><i style="width:'+score+'%"></i></div><b>'+status+'</b><small>'+confidence+' • '+current.length+' lançamentos no mês</small></div><div class="radar-insights"><div class="radar-metrics"><article><small>Despesas previstas</small><strong>'+brl(forecast)+'</strong><span>Fechamento estimado</span></article><article><small>Saldo projetado</small><strong class="'+(salary>0?(projected>=0?"amount-in":"amount-out"):"")+'">'+(salary>0?brl(projected):"—")+'</strong><span>'+(salary>0?"Renda prevista menos despesas":"Aguardando renda cadastrada")+'</span></article><article><small>Limite diário</small><strong>'+(spendLimit>0&&daysLeft>0?brl(Math.max(0,spendLimit-spent)/daysLeft):"—")+'</strong><span>'+(daysLeft>0?"Até o fim do mês":"Último dia do mês")+'</span></article></div><div class="radar-pillars">'+pillars.map(p=>'<div><span>'+p.name+'</span><div><i style="width:'+(p.points/25*100)+'%"></i></div><b>'+p.points+'/25</b></div>').join("")+'</div></div></div><div class="radar-action"><div><span class="eyebrow">PRÓXIMA MELHOR AÇÃO</span><p>'+escapeHtml(actions[0])+'</p></div><span class="radar-action-mark">↗</span></div><details class="radar-more"><summary>Ver recomendações e como calculamos</summary><ul>'+actions.slice(1).map(x=>'<li>'+escapeHtml(x)+'</li>').join("")+'</ul><p class="muted small">Índice educativo e determinístico, calculado a partir de fluxo projetado, limite de despesas, compatibilidade da meta e quantidade de lançamentos. A previsão de despesas extrapola linearmente o ritmo observado; não é garantia de resultado. A pontuação é uma referência interna, não uma avaliação de crédito.</p><p class="muted small">'+escapeHtml(forecastNote)+'</p></details>';
}


function renderBehavior360(){
 const host=$("behavior360");if(!host||!household)return;
 const now=new Date(),currentKey=monthNow(),elapsed=Math.max(1,now.getDate()),daysInMonth=new Date(now.getFullYear(),now.getMonth()+1,0).getDate();
 const monthKey=d=>d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0");
 const completed=[];
 for(let offset=1;offset<=6;offset++){const d=new Date(now.getFullYear(),now.getMonth()-offset,1);completed.push(monthKey(d))}
 const historical=transactions.filter(t=>t.type==="expense"&&completed.includes(String(t.transaction_date).slice(0,7)));
 const current=transactions.filter(t=>t.type==="expense"&&String(t.transaction_date).startsWith(currentKey));
 const monthsWithData=completed.filter(k=>historical.some(t=>String(t.transaction_date).startsWith(k))).slice(0,3);
 const baselineMonths=monthsWithData.length;
 const money=v=>brl(v);
 const byCategory={};
 historical.forEach(t=>{const cat=String(t.category||"Outros");byCategory[cat]??={};const key=String(t.transaction_date).slice(0,7);byCategory[cat][key]=(byCategory[cat][key]||0)+Number(t.amount||0)});
 const currentCats={};
 current.forEach(t=>{const cat=String(t.category||"Outros");currentCats[cat]=(currentCats[cat]||0)+Number(t.amount||0)});
 const anomalies=Object.entries(byCategory).map(([name,values])=>{
  const base=monthsWithData.reduce((s,k)=>s+(values[k]||0),0)/Math.max(1,baselineMonths);
  const actual=currentCats[name]||0,projected=actual/elapsed*daysInMonth;
  return {name,base,actual,projected,delta:projected-base,pct:base>0?(projected/base-1)*100:0};
 }).filter(x=>baselineMonths>=2&&x.base>=50&&x.projected>x.base*1.25&&x.delta>=50).sort((x,y)=>y.delta-x.delta).slice(0,3);
 const recurringMap={};
 transactions.filter(t=>t.type==="expense"&&t.description&&t.description.trim().length>=4).forEach(t=>{
  const name=String(t.description).trim().toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9 ]/g," ").replace(/\s+/g," ").trim();
  if(!name)return;
  const key=name+"|"+String(t.category||"");
  (recurringMap[key]??={name:String(t.description).trim(),category:String(t.category||"Outros"),months:{},amounts:[]}).months[String(t.transaction_date).slice(0,7)]=true;
  recurringMap[key].amounts.push(Number(t.amount||0));
 });
 const recurring=Object.values(recurringMap).map(x=>{
  const monthCount=Object.keys(x.months).length,avg=x.amounts.reduce((s,v)=>s+v,0)/x.amounts.length;
  const variance=avg?Math.sqrt(x.amounts.reduce((s,v)=>s+(v-avg)**2,0)/x.amounts.length)/avg:1;
  return {...x,monthCount,avg,variance};
 }).filter(x=>x.monthCount>=2&&x.variance<=.2).sort((x,y)=>y.monthCount-x.monthCount||y.avg-x.avg).slice(0,4);
 const confidence=baselineMonths>=3?"Histórico de 3 meses ou mais":baselineMonths===2?"Histórico parcial de 2 meses":"Histórico ainda insuficiente";
 const alertHtml=anomalies.length?anomalies.map(x=>'<article class="behavior-alert"><div><b>'+escapeHtml(x.name)+'</b><small>Projeção '+money(x.projected)+' · média '+money(x.base)+'</small></div><strong>+'+Math.round(x.pct)+'%</strong></article>').join(""):'<p class="empty">Ainda não identificamos aumentos relevantes nas categorias com histórico suficiente.</p>';
 const recurringHtml=recurring.length?recurring.map(x=>'<article class="behavior-recurring"><div><b>'+escapeHtml(x.name)+'</b><small>'+escapeHtml(x.category)+' · '+x.monthCount+' meses identificados</small></div><strong>'+money(x.avg)+'</strong></article>').join(""):'<p class="empty">Ainda não há lançamentos repetidos suficientes para sugerir despesas recorrentes.</p>';
 host.innerHTML='<div class="behavior-head"><div><span class="eyebrow">PADRÕES E HÁBITOS</span><h3>O que seu histórico está revelando</h3></div><span class="month-tag">'+confidence+'</span></div><div class="behavior-grid"><section><div class="behavior-section-title"><b>Variações fora do padrão</b><small>Projeção do mês versus média histórica</small></div>'+alertHtml+'</section><section><div class="behavior-section-title"><b>Possíveis despesas recorrentes</b><small>Descrições semelhantes em meses diferentes</small></div>'+recurringHtml+'</section></div><p class="muted small behavior-foot">Análise local baseada nos lançamentos deste espaço. Recorrências são sugestões, não débitos automáticos confirmados. Projeções consideram o ritmo observado até hoje e podem mudar.</p>';
}

function renderInsights(){
  const host=$("insightsGrid");if(!host)return;
  const now=new Date(),month=monthNow(),daysInMonth=new Date(now.getFullYear(),now.getMonth()+1,0).getDate(),daysElapsed=Math.max(1,now.getDate());
  const current=transactions.filter(t=>String(t.transaction_date).startsWith(month));
  const previousDate=new Date(now.getFullYear(),now.getMonth()-1,1),previousKey=previousDate.getFullYear()+"-"+String(previousDate.getMonth()+1).padStart(2,"0");
  const previous=transactions.filter(t=>String(t.transaction_date).startsWith(previousKey));
  const sum=(rows,type)=>rows.filter(t=>t.type===type).reduce((v,t)=>v+Number(t.amount||0),0);
  const spent=sum(current,"expense"),income=sum(current,"income"),prevSpent=sum(previous,"expense");
  const forecast=spent/daysElapsed*daysInMonth;
  const goal=Number(household?.target_amount||0),allIncome=sum(transactions,"income"),allExpense=sum(transactions,"expense"),saved=Math.max(0,allIncome-allExpense),remaining=Math.max(0,goal-saved);
  const required=Number(household?.monthly_goal||0),profileIncome=Number(incomeProfile?.monthly_net_income||0),extra=current.filter(t=>t.type==="income"&&t.category==="Renda extra").reduce((s,t)=>s+Number(t.amount),0),planned=profileIncome+extra,spendLimit=Math.max(0,planned-required);
  const cats={};current.filter(t=>t.type==="expense").forEach(t=>cats[t.category]=(cats[t.category]||0)+Number(t.amount));
  const oldCats={};previous.filter(t=>t.type==="expense").forEach(t=>oldCats[t.category]=(oldCats[t.category]||0)+Number(t.amount));
  const jumps=Object.entries(cats).map(([name,value])=>({name,value,old:oldCats[name]||0,delta:value-(oldCats[name]||0)})).filter(x=>x.old>0&&x.delta>50&&x.value>x.old*1.25).sort((x,y)=>y.delta-x.delta);
  const alerts=[];
  if(spendLimit>0&&forecast>spendLimit*1.05)alerts.push("No ritmo atual, suas despesas podem ultrapassar o limite planejado em cerca de "+brl(forecast-spendLimit)+".");
  if(jumps.length)alerts.push("A categoria "+jumps[0].name+" já está "+Math.round((jumps[0].value/jumps[0].old-1)*100)+"% acima do mês anterior.");
  if(income>0&&spent/income>.85)alerts.push("Você já comprometeu "+Math.round(spent/income*100)+"% das receitas registradas neste mês.");
  const status=alerts.length?"Atenção aos gastos":"Seu acompanhamento está em dia";
  const primary=alerts[0]|| (goal>0&&remaining>0?"Faltam "+brl(remaining)+" para sua meta. Continue acompanhando o ritmo de economia.":"Registre suas movimentações para receber análises mais precisas.");
  const cards=[
    {label:"Previsão de despesas",value:brl(forecast),note:"Estimativa até o fim do mês"},
    {label:"Economia registrada",value:brl(income-spent),note:income>0?Math.round((income-spent)/income*100)+"% das receitas do mês":"Aguardando receitas"},
    {label:"Meta ainda necessária",value:goal?brl(remaining):"Não configurada",note:required>0?brl(required)+" necessários por mês":"Configure sua meta e prazo"}
  ];
  host.innerHTML='<div class="insight-status '+(alerts.length?'insight-warning':'')+'"><div><span class="eyebrow">LEITURA DO SEU CENÁRIO</span><b>'+escapeHtml(status)+'</b><p>'+escapeHtml(primary)+'</p></div><span class="insight-mark">'+(alerts.length?'!':'✓')+'</span></div><div class="insight-cards">'+cards.map(x=>'<article><small>'+escapeHtml(x.label)+'</small><strong>'+escapeHtml(x.value)+'</strong><span>'+escapeHtml(x.note)+'</span></article>').join('')+'</div>'+(alerts.length?'<ul class="insight-alerts">'+alerts.map(x=>'<li>'+escapeHtml(x)+'</li>').join('')+'</ul>':'<p class="muted small insight-foot">As análises são estimativas baseadas nos lançamentos registrados; mantenha suas movimentações atualizadas.</p>');
}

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
function hasPremiumAccess(){return !!currentSubscription&&["plus","family"].includes(currentSubscription.plan_code)&&currentSubscription.status==="active"&&(!currentSubscription.current_period_end||Date.parse(currentSubscription.current_period_end)>Date.now())}
function navigate(page){if(["investments","ai"].includes(page)&&!hasPremiumAccess()){toast("Este recurso está disponível nos planos Plus e Family. Consulte seu plano em Configurações.");page="settings"}document.querySelectorAll(".nav").forEach(n=>n.classList.toggle("active",n.dataset.page===page));$("workspace").classList.toggle("hidden",page!=="dashboard"||!household);$("transactionsPage").classList.toggle("hidden",page!=="transactions"||!household);$("investmentsPage").classList.toggle("hidden",page!=="investments"||!household);$("settingsPage").classList.toggle("hidden",page!=="settings"||!household);$("aiPage").classList.toggle("hidden",page!=="ai"||!household);$("pageTitle").textContent=page==="dashboard"?"Visão geral":page==="transactions"?"Movimentações":page==="investments"?"Investimentos":page==="ai"?"Financeiro360 IA":"Configurações";if(page==="investments")loadInvestments();if(page==="settings")loadPasskeys()}
document.querySelectorAll(".nav").forEach(n=>n.addEventListener("click",()=>navigate(n.dataset.page)));$("filterType").addEventListener("change",renderHistory);$("filterMonth").addEventListener("change",renderHistory);
$("settingsForm").addEventListener("submit",async e=>{e.preventDefault();const name=$("settingHouseholdName").value.trim(),goal=Number($("settingGoal").value),deadline=$("settingGoalDeadline").value||null,netIncome=Number($("settingNetIncome").value||0),payday=$("settingPayday").value?Number($("settingPayday").value):null,savingPct=Number($("settingSavingPercent").value);if(goal<=0||!Number.isFinite(goal)){toast("Informe um valor total de meta maior que zero.");return}if(!deadline){toast("Escolha a data final para calcular a economia necessária.");return}if(deadline<today()){toast("A data da meta precisa ser hoje ou uma data futura.");return}if(savingPct<0||savingPct>100||!Number.isFinite(savingPct)){toast("Informe uma porcentagem entre 0 e 100%.");return}if(payday!==null&&(payday<1||payday>31)){toast("O dia de recebimento deve estar entre 1 e 31.");return}const nowDate=new Date(today()+"T12:00:00"),endDate=new Date(deadline+"T12:00:00"),months=(endDate.getFullYear()-nowDate.getFullYear())*12+endDate.getMonth()-nowDate.getMonth()+1,accumulated=Math.max(0,transactions.filter(t=>t.type==="income").reduce((s,t)=>s+Number(t.amount),0)-transactions.filter(t=>t.type==="expense").reduce((s,t)=>s+Number(t.amount),0)),requiredMonthly=Math.max(0,goal-accumulated)/Math.max(1,months);const {error}=await db.from("households").update({name,target_amount:goal,monthly_goal:requiredMonthly,goal_deadline:deadline}).eq("id",household.id);if(error){toast(friendlyError(error));return}const {error:profileError}=await db.from("income_profiles").upsert({household_id:household.id,user_id:currentUser.id,monthly_net_income:netIncome,payday,saving_percentage:savingPct,updated_at:new Date().toISOString()},{onConflict:"household_id,user_id"});if(profileError){toast(friendlyError(profileError));return}household.name=name;household.target_amount=goal;household.monthly_goal=requiredMonthly;household.goal_deadline=deadline;incomeProfile={monthly_net_income:netIncome,payday,saving_percentage:savingPct};$("householdNameView").textContent=name;renderDashboard();toast("Planejamento financeiro salvo.")});

async function loadInvestments(){if(!household||!currentUser)return;const [positions,prefs]=await Promise.all([db.from("investment_positions").select("*").eq("household_id",household.id).eq("user_id",currentUser.id).order("created_at",{ascending:false}),db.from("investment_preferences").select("*").eq("household_id",household.id).eq("user_id",currentUser.id).maybeSingle()]);if(positions.error){toast(friendlyError(positions.error));return}investmentPositions=positions.data||[];investmentPreferences=prefs.data||null;if(investmentPreferences){$("advisorObjective").value=investmentPreferences.objective;$("advisorHorizon").value=investmentPreferences.horizon_months;$("advisorRisk").value=investmentPreferences.risk_profile;$("advisorLiquidity").value=investmentPreferences.liquidity_need;$("advisorInitial").value=investmentPreferences.initial_amount;$("advisorMonthly").value=investmentPreferences.monthly_contribution}renderInvestments();if(investmentPreferences)renderAdvisorReport(investmentPreferences)}
function futureValue(initial,monthly,months,annualRate){
  const r=Math.pow(1+annualRate/100,1/12)-1;
  let balance=initial;
  for(let i=0;i<months;i++) balance=balance*(1+r)+monthly;
  return balance;
}
function portfolioVolatility(weights,vols){
  const corr=[[1,.15,.05,0],[.15,1,.25,.05],[.05,.25,1,.55],[0,.05,.55,1]];
  let variance=0;
  for(let i=0;i<4;i++)for(let j=0;j<4;j++)variance+=weights[i]*weights[j]*vols[i]*vols[j]*corr[i][j];
  return Math.sqrt(Math.max(0,variance));
}
function optimizePortfolio(p,macro){
  const dailyCdi=Number(String(macro.find(x=>x.name==="CDI diário")?.value||"").replace("%","").replace(",","."));
  const selic=Number(String(macro.find(x=>x.name==="Selic meta")?.value||"").replace("%","").replace(",","."));
  const ipcaRaw=String(macro.find(x=>x.name==="IPCA mensal")?.value||"").replace("%","").replace(",",".");
  const monthlyIpca=ipcaRaw.trim()===""?NaN:Number(ipcaRaw);
  const cdiAnnual=dailyCdi>0?(Math.pow(1+dailyCdi/100,252)-1)*100:selic;
  if(!Number.isFinite(cdiAnnual)||cdiAnnual<=0)throw new Error("O Banco Central não retornou um CDI/Selic válido. Atualize os dados de mercado e tente novamente.");
  const ipcaAnnual=Number.isFinite(monthlyIpca)?(Math.pow(1+monthlyIpca/100,12)-1)*100:4.5;
  const returns=[cdiAnnual,(1+ipcaAnnual/100)*1.05*100-100,cdiAnnual+3.5,cdiAnnual+8];
  const pessimistic=[Math.max(0,cdiAnnual-2),ipcaAnnual+1,-25,-60];
  const optimistic=[cdiAnnual+1,ipcaAnnual+7,30,75];
  const vols=[1.5,7,22,65],months=Number(p.horizon_months),risk=p.risk_profile;
  let maxVariable=risk==="conservador"?10:risk==="moderado"?40:70;
  if(months<=12)maxVariable=0;else if(months<=36)maxVariable=Math.min(maxVariable,20);else if(months<=60)maxVariable=Math.min(maxVariable,45);
  if(p.objective==="reserva"||p.liquidity_need==="imediata")maxVariable=0;
  const maxCrypto=risk==="arrojado"&&months>60&&p.liquidity_need!=="imediata"&&p.objective!=="reserva"?5:0;
  const lambda=risk==="conservador" ? 0.28 : risk==="moderado" ? 0.16 : 0.08;
  const candidates=[];
  for(let fixed=0;fixed<=100;fixed+=5)for(let inflation=0;inflation<=100-fixed;inflation+=5)for(let equity=0;equity<=100-fixed-inflation;equity+=5){
    const crypto=100-fixed-inflation-equity;
    if(crypto%5!==0||equity+crypto>maxVariable||crypto>maxCrypto)continue;
    const w=[fixed/100,inflation/100,equity/100,crypto/100];
    const expected=w.reduce((s,x,i)=>s+x*returns[i],0);
    const down=w.reduce((s,x,i)=>s+x*pessimistic[i],0);
    const up=w.reduce((s,x,i)=>s+x*optimistic[i],0);
    const volatility=portfolioVolatility(w,vols);
    const score=expected-lambda*volatility;
    candidates.push({weights:[fixed,inflation,equity,crypto],expected,down,up,volatility,score});
  }
  if(!candidates.length)throw new Error("Não foi possível montar cenários compatíveis com os limites informados.");
  candidates.sort((x,y)=>y.score-x.score);
  const best=candidates[0];
  const defensive={weights:[100,0,0,0],expected:returns[0],down:pessimistic[0],up:optimistic[0],volatility:vols[0],score:returns[0]-lambda*vols[0]};
  const growth=candidates.filter(x=>x.weights[2]+x.weights[3]===maxVariable).sort((x,y)=>y.expected-x.expected)[0]||best;
  return {best,defensive,growth,returns,pessimistic,optimistic,cdiAnnual,selic,ipcaAnnual,monthlyIpca,vols,lambda,combinations:candidates.length,maxVariable,maxCrypto};
}
async function renderAdvisorReport(p){
  const host=$("advisorReport");if(!host)return;
  host.innerHTML='<p class="muted small">Consultando indicadores oficiais e comparando combinações de carteira…</p>';
  try{
    const {data,error}=await db.functions.invoke("market-data",{body:{action:"market_overview"}});
    if(error)throw error;
    const macro=data?.macro||[];
    const result=optimizePortfolio(p,macro);
    const initial=Number(p.initial_amount||0),monthly=Number(p.monthly_contribution||0),months=Number(p.horizon_months||1);
    const portfolioCurrent=investmentPositions.reduce((s,x)=>s+Number(x.current_value||0),0);
    const startingCapital=initial+portfolioCurrent;
    const goal=Number(household?.target_amount||0);
    const best=result.best;
    const baseValue=futureValue(startingCapital,monthly,months,best.expected);
    const downValue=futureValue(startingCapital,monthly,months,best.down);
    const upValue=futureValue(startingCapital,monthly,months,best.up);
    const contributed=startingCapital+monthly*months;
    const fmt=n=>Number(n).toLocaleString("pt-BR",{maximumFractionDigits:1});
    const allocNames=["Pós-fixado / liquidez","Proteção inflacionária (IPCA+)","Renda variável diversificada","Criptoativos"];
    const allocation=best.weights.map((pct,i)=>({name:allocNames[i],pct})).filter(x=>x.pct>0);
    const objectiveNames={reserva:"Reserva de emergência",moradia:"Compra de imóvel ou bem",renda:"Renda futura",crescimento:"Crescimento do patrimônio",aposentadoria:"Aposentadoria / longo prazo"};
    const strategy=(x)=>futureValue(startingCapital,monthly,months,x.expected);
    const strategies=[{name:"Mais defensiva",item:result.defensive},{name:"Melhor equilíbrio calculado",item:best},{name:"Maior exposição permitida a risco",item:result.growth}];
    const portfolioTotal=investmentPositions.reduce((s,x)=>s+Number(x.invested_amount||0),0);
    const fixedNow=investmentPositions.filter(x=>x.asset_type==="renda_fixa").reduce((s,x)=>s+Number(x.invested_amount||0),0);
    const variableNow=investmentPositions.filter(x=>["acao","fii","etf","cripto","cambio"].includes(x.asset_type)).reduce((s,x)=>s+Number(x.invested_amount||0),0);
    const warnings=[];
    if(months<=12||p.objective==="reserva"||p.liquidity_need==="imediata")warnings.push("Pelo prazo curto, objetivo de reserva ou necessidade de resgate imediato, o motor bloqueou renda variável e criptoativos nesta análise.");
    if(goal>0&&baseValue<goal)warnings.push("Mesmo no cenário central, a estratégia calculada não alcança a meta cadastrada. O sistema não aumentou artificialmente a rentabilidade para forçar o resultado.");
    if(portfolioTotal>0)warnings.push("Sua carteira atual foi considerada apenas para comparação de composição; os ativos não foram reprecificados individualmente nesta análise.");
    host.innerHTML='<div class="advisor-verdict"><span class="eyebrow">CONCLUSÃO DO MOTOR QUANTITATIVO</span><h3>'+ (best.weights[0]>=80?'Eu priorizaria renda fixa pós-fixada neste cenário.':best.weights[2]+best.weights[3]>=35?'O cenário calculado favorece uma carteira diversificada com participação relevante em renda variável.':'Eu priorizaria uma combinação de renda fixa e proteção contra inflação.')+'</h3><p>Entre '+result.combinations+' combinações válidas, esta apresentou a maior pontuação de retorno ajustado ao risco dentro dos limites do seu perfil, prazo e liquidez.</p></div>'+
    '<div class="advisor-summary"><div><small>Objetivo</small><b>'+escapeHtml(objectiveNames[p.objective]||p.objective)+'</b></div><div><small>Prazo</small><b>'+months+' meses</b></div><div><small>CDI anualizado observado</small><b>'+fmt(result.cdiAnnual)+'%</b></div></div>'+
    '<h3>Alocação que o modelo selecionou</h3><div class="advisor-allocation">'+allocation.map(x=>'<div class="advisor-allocation-row"><div><span>'+x.name+'</span><b>'+fmt(x.pct)+'%</b></div><div class="advisor-track"><i style="width:'+x.pct+'%"></i></div><small>Valor inicial: '+brl(startingCapital*x.pct/100)+' • Aporte mensal: '+brl(monthly*x.pct/100)+'</small></div>').join("")+'</div>'+
    '<h3>Quanto isso poderia representar no seu prazo</h3><div class="advisor-scenarios"><article><small>Cenário desfavorável</small><b>'+brl(downValue)+'</b><span>Premissas de estresse, não pior caso.</span></article><article class="advisor-scenario-main"><small>Cenário central do modelo</small><b>'+brl(baseValue)+'</b><span>Retorno anual nominal assumido: '+fmt(best.expected)+'%.</span></article><article><small>Cenário favorável</small><b>'+brl(upValue)+'</b><span>Premissas otimistas, não previsão.</span></article></div>'+
    (goal>0?'<div class="advisor-goal"><b>Meta cadastrada: '+brl(goal)+'</b><span>'+ (baseValue>=goal?'No cenário central, a projeção supera a meta em '+brl(baseValue-goal)+'.':'No cenário central, ainda faltariam '+brl(goal-baseValue)+' para a meta.')+'</span><small>Total considerado sem rendimento: '+brl(contributed)+'</small></div>':'')+
    '<h3>Comparação entre estratégias</h3><div class="advisor-strategy-table">'+strategies.map(s=>'<div><span>'+s.name+'</span><b>'+brl(strategy(s.item))+'</b><small>Retorno assumido '+fmt(s.item.expected)+'% a.a. • volatilidade estimada '+fmt(s.item.volatility)+'% a.a.</small></div>').join("")+'</div>'+
    '<h3>O que o modelo observou</h3><p class="muted small">CDI anualizado a partir da última taxa diária divulgada pelo Banco Central: '+fmt(result.cdiAnnual)+'%. Selic meta informada: '+(Number.isFinite(result.selic)&&result.selic>0?fmt(result.selic)+'%':'indisponível')+'. IPCA mensal mais recente anualizado matematicamente: '+fmt(result.ipcaAnnual)+'% (não é projeção oficial de inflação).</p>'+
    (warnings.length?'<ul class="advisor-warnings">'+warnings.map(x=>'<li>'+escapeHtml(x)+'</li>').join("")+'</ul>':'')+
    '<p class="muted small advisor-foot">Método: grade de alocação em passos de 5 pontos percentuais, com '+result.combinations+' combinações válidas. CDI usa dado observado; IPCA+ considera prêmio real hipotético de 5% a.a.; renda variável usa prêmio de risco hipotético de 3,5 p.p. sobre CDI; cripto usa 8 p.p. adicionais. Volatilidades, correlações e cenários desfavoráveis/favoráveis são premissas do modelo, não estatísticas garantidas nem previsões. Não compara todos os produtos do mercado, não incorpora taxas, IR, IOF, spreads, crédito ou garantias. Confirme taxas e liquidez no emissor antes de investir. Não sou consultor financeiro.</p>'+
    (portfolioTotal?'<p class="muted small">Carteira cadastrada: '+brl(portfolioTotal)+' aplicado • renda fixa '+fmt(fixedNow/portfolioTotal*100)+'% • renda variável/cripto '+fmt(variableNow/portfolioTotal*100)+'%.</p>':'');
  }catch(err){host.innerHTML='<p class="advisor-warnings">'+escapeHtml(friendlyError(err))+'</p><p class="muted small">A análise precisa dos indicadores do Banco Central para não inventar taxas. Clique em “Atualizar dados” e tente novamente.</p>'}
}
$("advisorForm").addEventListener("submit",async e=>{
  e.preventDefault();
  const p={household_id:household.id,user_id:currentUser.id,objective:$("advisorObjective").value,horizon_months:Number($("advisorHorizon").value),risk_profile:$("advisorRisk").value,liquidity_need:$("advisorLiquidity").value,initial_amount:Number($("advisorInitial").value||0),monthly_contribution:Number($("advisorMonthly").value||0),updated_at:new Date().toISOString()};
  if(!Number.isInteger(p.horizon_months)||p.horizon_months<1||p.horizon_months>600||p.initial_amount<0||p.monthly_contribution<0){toast("Confira prazo e valores informados.");return}
  const {error}=await db.from("investment_preferences").upsert(p,{onConflict:"household_id,user_id"});
  if(error){toast(friendlyError(error));return}
  investmentPreferences=p;
  await renderAdvisorReport(p);
  toast("Comparação de cenários concluída.");
});
function renderInvestments(){const applied=investmentPositions.reduce((s,p)=>s+Number(p.invested_amount||0),0),current=investmentPositions.reduce((s,p)=>s+Number(p.current_value||0),0);$("investedTotal").textContent=brl(applied);$("currentInvestedTotal").textContent=brl(current);$("investmentProfit").textContent=brl(current-applied);$("investmentList").innerHTML=investmentPositions.length?investmentPositions.map(p=>'<article class="investment-row"><div class="investment-main"><b>'+escapeHtml(p.asset_name)+'</b><small>'+escapeHtml(p.asset_symbol||p.asset_type.toUpperCase())+' • '+escapeHtml(p.institution||"Instituição não informada")+'</small></div><div><small>Aplicado</small><b>'+brl(p.invested_amount)+'</b></div><div><small>Valor atual</small><b>'+brl(p.current_value)+'</b></div><div class="'+(Number(p.current_value)>=Number(p.invested_amount)?"amount-in":"amount-out")+'"><small>Resultado</small><b>'+brl(Number(p.current_value)-Number(p.invested_amount))+'</b></div><button class="table-action" data-remove-investment="'+p.id+'">Excluir</button></article>').join(""):'<p class="empty">Você ainda não cadastrou investimentos. Clique em “Novo investimento” para começar.</p>';calculateSimulation();renderMarketCompareOptions()}
function renderMarketCompareOptions(){
 const select=$("marketComparePosition");if(!select)return;
 const eligible=investmentPositions.filter(p=>p.asset_type==="renda_fixa");
 select.replaceChildren();
 if(eligible.length){
  const group=document.createElement("optgroup");group.label="Investimentos cadastrados";
  for(const p of eligible){const o=document.createElement("option");o.value="position:"+p.id;o.textContent=p.asset_name+(p.institution?" · "+p.institution:"");group.appendChild(o)}
  select.appendChild(group);
 }
 const manual=document.createElement("optgroup");manual.label="Comparar sem cadastrar";
 const options=[["CDB","CDB"],["LCI/LCA","LCI ou LCA"],["Tesouro Selic","Tesouro Selic"],["Tesouro Prefixado","Tesouro Prefixado"],["Tesouro IPCA+","Tesouro IPCA+"],["Poupança","Poupança"],["Fundo de renda fixa","Fundo de renda fixa"],["Outro investimento","Outro investimento"]];
 for(const [label,value] of options){const o=document.createElement("option");o.value="manual:"+value;o.textContent=label;manual.appendChild(o)}
 select.appendChild(manual);
 if(!eligible.length)select.value="manual:CDB";
}
function renderMarketComparison(data,position){
 const host=$("marketComparisonResults");if(!host)return;host.replaceChildren();
 const intro=document.createElement("div");intro.className="market-comparison-current";
 const title=document.createElement("b");title.textContent="Referência atual: "+position.asset_name;
 const meta=document.createElement("span");meta.textContent=position.invested_amount>0?"Aplicado "+brl(position.invested_amount)+" · Valor atual informado "+brl(position.current_value):"Comparação de referência. Você não precisa cadastrar ou informar valores para consultar as alternativas.";
 intro.append(title,meta);host.appendChild(intro);
 const cards=document.createElement("div");cards.className="market-comparison-cards";
 for(const item of (data.alternatives||[])){
  const card=document.createElement("article");card.className="market-comparison-card";
  const name=document.createElement("h3");name.textContent=item.name;
  const rate=document.createElement("strong");rate.className="market-comparison-rate";rate.textContent=item.rate_label;
  const maturity=document.createElement("small");maturity.textContent="Vencimento: "+(item.maturity_date||"Não informado");
  const risk=document.createElement("p");risk.textContent="Risco: "+item.risk_level+". "+item.risk_detail;
  const liquidity=document.createElement("p");liquidity.textContent="Liquidez: "+item.liquidity;
  const category=document.createElement("span");category.className="market-comparison-tag";category.textContent=item.category;
  card.append(name,rate,maturity,risk,liquidity,category);cards.appendChild(card)
 }
 host.appendChild(cards);
 const source=document.createElement("small");source.className="market-comparison-source";source.textContent="Dados do Tesouro Nacional · Data-base: "+(data.base_date||"não informada")+" · Consulta: "+new Date(data.checked_at).toLocaleString("pt-BR");host.appendChild(source);
 const caution=document.createElement("p");caution.className="market-comparison-caution";caution.textContent="Estas são referências de títulos públicos, não uma promessa de rentabilidade superior ao produto atual. Taxas de títulos com indexadores diferentes não são diretamente equivalentes. Venda antecipada pode gerar oscilação de preço. O retorno líquido depende de impostos, prazo e custos.";host.appendChild(caution)
}
$("runMarketComparison")?.addEventListener("click",async()=>{
 const button=$("runMarketComparison"),selected=$("marketComparePosition")?.value||"",horizon=Math.max(1,Math.min(600,Number($("marketCompareHorizon")?.value)||24)),host=$("marketComparisonResults");
 let position=null,selectedName="";
 if(selected.startsWith("position:")){position=investmentPositions.find(p=>p.id===selected.slice(9));selectedName=position?.asset_name||""}
 else if(selected.startsWith("manual:")){selectedName=selected.slice(7);position={asset_name:selectedName,invested_amount:0,current_value:0}}
 if(!position){host.textContent="Selecione seu investimento atual ou escolha uma opção de referência.";return}
 button.disabled=true;button.textContent="Consultando mercado…";host.innerHTML='<p class="muted small">Consultando as taxas oficiais do Tesouro Nacional. A primeira consulta pode levar alguns segundos…</p>';
 try{
  const {data,error}=await db.functions.invoke("market-data",{body:{action:"treasury_alternatives",horizon_months:horizon,selected_name:selectedName}});
  if(error)throw error;
  if(!data?.alternatives||data.alternatives.length!==2)throw new Error(data?.error||"A fonte não retornou duas alternativas válidas.");
  renderMarketComparison(data,position)
 }catch(err){host.replaceChildren();const msg=document.createElement("p");msg.className="market-comparison-error";msg.textContent="Não foi possível consultar o Tesouro Nacional: "+(err?.message||friendlyError(err)||"erro inesperado")+". Tente novamente em instantes.";host.appendChild(msg)}
 finally{button.disabled=false;button.textContent="Buscar alternativas"}
});
function calculateSimulation(){const initial=Math.max(0,Number($("simInitial")?.value||0)),monthly=Math.max(0,Number($("simMonthly")?.value||0)),annual=Number($("simRate")?.value||0),months=Math.max(1,Math.min(600,Number($("simMonths")?.value||1)));if(annual<=-100||annual>1000)return;const r=Math.pow(1+annual/100,1/12)-1;let balance=initial;for(let i=0;i<months;i++)balance=balance*(1+r)+monthly;const contributed=initial+monthly*months;$("simResult").textContent=brl(balance);$("simContributed").textContent=brl(contributed);$("simEarnings").textContent=brl(balance-contributed)}
["simInitial","simMonthly","simRate","simMonths"].forEach(id=>$(id)?.addEventListener("input",calculateSimulation));
function openInvestment(){$("investmentForm").reset();$("invQuantity").value="0";$("invAverage").value="0";message("investmentMessage","");$("investmentDialog").showModal()}
$("addInvestment").addEventListener("click",openInvestment);$("closeInvestment").onclick=$("cancelInvestment").onclick=()=>$("investmentDialog").close();
$("investmentForm").addEventListener("submit",async e=>{e.preventDefault();const payload={household_id:household.id,user_id:currentUser.id,asset_type:$("invType").value,asset_name:$("invName").value.trim(),asset_symbol:$("invSymbol").value.trim().toUpperCase(),institution:$("invInstitution").value.trim()||null,invested_amount:Number($("invAmount").value),current_value:Number($("invCurrent").value),quantity:Number($("invQuantity").value||0),average_price:Number($("invAverage").value||0),yield_percent:Number($("invAmount").value)>0?(Number($("invCurrent").value)/Number($("invAmount").value)-1)*100:0};try{const {error}=await db.from("investment_positions").insert(payload);if(error)throw error;$("investmentDialog").close();toast("Investimento cadastrado.");await loadInvestments()}catch(err){message("investmentMessage",friendlyError(err),true)}});
document.addEventListener("click",async e=>{const del=e.target.closest("[data-remove-investment]");if(del){if(!confirm("Excluir este investimento da carteira?"))return;const {error}=await db.from("investment_positions").delete().eq("id",del.dataset.removeInvestment).eq("user_id",currentUser.id);if(error)toast(friendlyError(error));else{toast("Investimento excluído.");await loadInvestments()}}});
$("refreshMarket").addEventListener("click",async()=>{const btn=$("refreshMarket");btn.disabled=true;$("marketStatus").textContent="Consultando indicadores oficiais…";try{const {data,error}=await db.functions.invoke("market-data",{body:{action:"market_overview"}});if(error)throw error;const macro=data?.macro||[];const host=$("marketList");host.replaceChildren();if(macro.length){for(const item of macro){const row=document.createElement("article");row.className="market-row";const name=document.createElement("b");name.textContent=item.name;const value=document.createElement("span");value.textContent=item.value;const meta=document.createElement("small");meta.textContent=(item.date||"Data não informada")+" • "+item.source+" • Série "+item.series_code;row.append(name,value,meta);host.appendChild(row)}}else{const empty=document.createElement("p");empty.className="empty";empty.textContent="Os indicadores oficiais estão temporariamente indisponíveis. Tente novamente mais tarde.";host.appendChild(empty)}$("marketStatus").textContent="Consulta concluída em "+new Date(data.checked_at||Date.now()).toLocaleString("pt-BR")+". Ações, ETFs, FIIs e cripto ainda não exibem cotações: aguardam fonte com licença comercial."}catch(err){$("marketStatus").textContent="Não foi possível consultar as fontes oficiais agora: "+friendlyError(err)+". A carteira e o simulador continuam disponíveis."}finally{btn.disabled=false}});


function renderMarketHistory(data){
 const host=$("marketHistoryChart"),summary=$("marketHistorySummary");if(!host||!summary)return;
 const points=data.points||[];if(points.length<2){host.textContent="Ainda não há dados suficientes para desenhar a tendência.";return}
 const values=points.map(p=>Number(p.value)),min=Math.min(...values),max=Math.max(...values),range=Math.max(.0001,max-min),avg=values.reduce((a,b)=>a+b,0)/values.length,last=values[values.length-1],first=values[0],change=last-first;
 const width=900,height=280,left=58,right=24,top=24,bottom=48,plotW=width-left-right,plotH=height-top-bottom;
 const x=i=>left+(i/(points.length-1))*plotW,y=v=>top+(1-(v-min)/range)*plotH;
 const path=points.map((p,i)=>(i?"L":"M")+x(i).toFixed(1)+" "+y(Number(p.value)).toFixed(1)).join(" ");
 const grid=[0,1,2,3].map(i=>{const v=min+(range*i/3),yy=y(v);return '<line x1="'+left+'" y1="'+yy+'" x2="'+(width-right)+'" y2="'+yy+'" stroke="rgba(125,165,178,.20)" stroke-dasharray="4 6"/><text x="'+(left-10)+'" y="'+(yy+4)+'" text-anchor="end" fill="#9bb6bd" font-size="11">'+v.toLocaleString("pt-BR",{maximumFractionDigits:2})+'</text>'}).join("");
 const labels=[0,Math.floor((points.length-1)/2),points.length-1].filter((v,i,a)=>a.indexOf(v)===i).map(i=>'<text x="'+x(i)+'" y="'+(height-15)+'" text-anchor="middle" fill="#9bb6bd" font-size="11">'+escapeHtml(points[i].label)+'</text>').join("");
 const dots=points.map((p,i)=>'<circle cx="'+x(i)+'" cy="'+y(Number(p.value))+'" r="'+(i===points.length-1?5:2.5)+'" fill="'+(i===points.length-1?'#79e5ca':'#75aeca')+'"><title>'+escapeHtml(p.label)+': '+Number(p.value).toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:4})+'%</title></circle>').join("");
 host.innerHTML='<div class="market-history-chart-inner"><svg viewBox="0 0 '+width+' '+height+'" role="img" aria-label="Gráfico histórico de '+escapeHtml(data.name)+'"><defs><linearGradient id="marketHistoryFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="#56d8c0" stop-opacity=".24"/><stop offset="100%" stop-color="#56d8c0" stop-opacity="0"/></linearGradient></defs>'+grid+'<path d="'+path+' L '+x(points.length-1)+' '+(height-bottom)+' L '+x(0)+' '+(height-bottom)+' Z" fill="url(#marketHistoryFill)"/><path d="'+path+'" fill="none" stroke="#79e5ca" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>'+dots+labels+'</svg></div>';
 const fmt=v=>Number(v).toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:4})+"%";
 const trend=change>0.00001?"alta":change< -0.00001?"queda":"estabilidade";
 const direction=change>0.00001?"↗":change< -0.00001?"↘":"→";
 summary.innerHTML='<div class="market-history-stat"><small>Último valor</small><b>'+fmt(last)+'</b><span>'+escapeHtml(points[points.length-1].label)+'</span></div><div class="market-history-stat"><small>Média do período</small><b>'+fmt(avg)+'</b><span>'+points.length+' observações mensais</span></div><div class="market-history-stat"><small>Variação no gráfico</small><b>'+direction+' '+(change>0?"+":"")+fmt(change)+'</b><span>Diferença entre primeiro e último ponto</span></div>';
 const interpretation=data.metric==="ipca"?"O IPCA representa a variação de preços em cada mês; não é a inflação acumulada do período.":data.metric==="cdi"?"O CDI foi composto a partir das taxas diárias, formando uma estimativa de acumulação mensal por mês-calendário.":"A Selic exibida é a meta anual vigente em cada mês, não o rendimento efetivo de um investimento.";
 const note=document.createElement("p");note.className="market-history-interpretation";note.textContent="Leitura automática: o indicador apresentou "+trend+" entre o primeiro e o último ponto. "+interpretation;summary.appendChild(note);
 $("marketHistorySource").textContent="Fonte: "+data.source+" · Série SGS "+(data.metric==="cdi"?"12":data.metric==="selic"?"432":"433")+" · Atualizado em "+new Date(data.checked_at).toLocaleString("pt-BR")+".";
}
$("loadMarketHistory")?.addEventListener("click",async()=>{
 const button=$("loadMarketHistory"),host=$("marketHistoryChart"),summary=$("marketHistorySummary");
 button.disabled=true;button.textContent="Analisando…";host.textContent="Consultando a série histórica oficial…";summary.replaceChildren();$("marketHistorySource").textContent="";
 try{const {data,error}=await db.functions.invoke("market-data",{body:{action:"market_history",metric:$("marketHistoryMetric").value,period_months:Number($("marketHistoryPeriod").value)}});if(error)throw error;if(!data?.points?.length)throw new Error(data?.error||"A série não retornou dados.");renderMarketHistory(data)}
 catch(err){host.textContent="Não foi possível carregar o histórico: "+friendlyError(err);summary.textContent="Tente novamente em instantes."}
 finally{button.disabled=false;button.textContent="Analisar histórico"}
});


function renderMarketAnalysis(data){
 const host=$("marketAnalysisResult"),source=$("marketAnalysisSource");if(!host)return;
 const fmt=v=>Number(v).toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2})+"%";
 const real=Number(data.real_return),label=real>0?"ganho real":real<0?"perda real":"estabilidade do poder de compra";
 const stats=[["CDI acumulado",data.cdi_accumulated],["IPCA acumulado",data.ipca_accumulated],["Resultado real",data.real_return]];
 host.replaceChildren();
 const cards=document.createElement("div");cards.className="market-analysis-cards";
 for(const [name,value] of stats){
  const card=document.createElement("div");card.className="market-analysis-stat";
  const small=document.createElement("small");small.textContent=name;
  const strong=document.createElement("b");strong.textContent=fmt(value);
  card.append(small,strong);cards.appendChild(card);
 }
 host.appendChild(cards);
 const note=document.createElement("p");note.className="market-history-interpretation";
 note.textContent="Entre "+data.from+" e "+data.to+" ("+data.months+" meses coincidentes), o CDI apresentou "+label+" de "+fmt(Math.abs(real))+" em relação ao IPCA. "+(real>0?"O CDI ficou acima da inflação no período.":real<0?"A inflação superou o CDI no período.":"Os dois indicadores ficaram praticamente equivalentes.");
 host.appendChild(note);
 const method=document.createElement("p");method.className="market-analysis-method";method.textContent="Cálculo: (1 + CDI acumulado) ÷ (1 + IPCA acumulado) − 1. Valores brutos, sem IR, IOF, taxas ou custos. A Selic atual é apenas referência de contexto: "+(data.selic_current||"indisponível")+".";
 host.appendChild(method);
 source.textContent="Fonte: "+data.source+" · Séries SGS 12 (CDI), 433 (IPCA) e 432 (Selic). Atualizado em "+new Date(data.checked_at).toLocaleString("pt-BR")+".";
}
$("runMarketAnalysis")?.addEventListener("click",async()=>{
 const button=$("runMarketAnalysis"),host=$("marketAnalysisResult");button.disabled=true;button.textContent="Comparando…";host.textContent="Calculando CDI e IPCA nos mesmos meses…";$("marketAnalysisSource").textContent="";
 try{const {data,error}=await db.functions.invoke("market-data",{body:{action:"market_analysis"}});if(error)throw error;if(!data||!Number.isFinite(Number(data.real_return)))throw new Error(data?.error||"Não foi possível calcular o resultado real.");renderMarketAnalysis(data)}
 catch(err){host.textContent="Não foi possível concluir a comparação: "+friendlyError(err)}
 finally{button.disabled=false;button.textContent="Comparar CDI e IPCA"}
});

let householdManageMembers=[];
async function loadHouseholdMembers(){
 const host=$("householdMembersList");if(!host||!household||!currentUser)return;
 host.replaceChildren();const loading=document.createElement("p");loading.className="muted small";loading.textContent="Carregando participantes…";host.appendChild(loading);
 try{
  const [{data:members,error},{data:subscription,error:subError}]=await Promise.all([
   db.from("household_members").select("user_id,role,invited_by").eq("household_id",household.id),
   db.from("user_subscriptions").select("plan_code,status").eq("user_id",currentUser.id).maybeSingle()
  ]);
  if(error)throw error;if(subError)throw subError;
  const list=Array.isArray(members)?members:[],isOwner=householdRole==="owner";
  const isFamily=!isOwner&&subscription?.plan_code==="family"&&subscription?.status==="active";
  const ownInvites=list.filter(m=>m.invited_by===currentUser.id).length;
  const canInvite=list.length<4&&(isOwner||(isFamily&&ownInvites<2));
  for(const button of [$("inviteOpen"),$("inviteOpen2")])if(button){button.disabled=!canInvite;button.title=!canInvite?(list.length>=4?"Espaço completo (4 pessoas).":"Seu plano não permite novos convites no momento."):"";}
  householdManageMembers=list.filter(member=>member.user_id!==currentUser.id&&member.role!=="owner"&&(isOwner||(isFamily&&member.invited_by===currentUser.id)));
  host.replaceChildren();
  const summary=document.createElement("p");summary.className="muted small";summary.textContent=isOwner?"Gerencie os participantes do espaço em uma tabela.":isFamily?"Você pode gerenciar as pessoas que convidou.":"Participantes do espaço compartilhado.";host.appendChild(summary);
  const manage=document.createElement("button");manage.type="button";manage.className="ghost";manage.id="manageHouseholdOpen";manage.textContent="Gerenciar participantes";manage.disabled=householdManageMembers.length===0;manage.addEventListener("click",openManageHousehold);host.appendChild(manage);
  renderHouseholdManageTable();
 }catch(err){host.replaceChildren();const error=document.createElement("p");error.className="notice error";error.textContent="Não foi possível carregar participantes: "+friendlyError(err);host.appendChild(error)}
}
function renderHouseholdManageTable(){
 const body=$("householdManageTableBody");if(!body)return;body.replaceChildren();
 if(!householdManageMembers.length){const row=document.createElement("tr");const cell=document.createElement("td");cell.colSpan=3;cell.className="empty";cell.textContent="Nenhuma pessoa disponível para remoção.";row.appendChild(cell);body.appendChild(row);$("removeHouseholdSelected").disabled=true;return}
 householdManageMembers.forEach((member,index)=>{
  const row=document.createElement("tr");
  const choice=document.createElement("td");const radio=document.createElement("input");radio.type="radio";radio.name="householdRemoveChoice";radio.value=member.user_id;radio.setAttribute("aria-label","Selecionar participante "+(index+1));choice.appendChild(radio);
  const person=document.createElement("td");const name=document.createElement("b");name.textContent="Participante "+(index+1);const code=document.createElement("small");code.className="muted";code.textContent="Identificação: "+member.user_id.slice(0,8);person.append(name,document.createElement("br"),code);
  const relation=document.createElement("td");relation.textContent=member.invited_by===currentUser.id?"Convidado por você":"Convidado por outro participante";
  row.append(choice,person,relation);body.appendChild(row);
 });
 $("removeHouseholdSelected").disabled=true;
 body.querySelectorAll('input[name="householdRemoveChoice"]').forEach(radio=>radio.addEventListener("change",()=>$("removeHouseholdSelected").disabled=false));
}
function openManageHousehold(){renderHouseholdManageTable();$("householdManageDialog").showModal()}
$("closeHouseholdManage").addEventListener("click",()=>$("householdManageDialog").close());
$("cancelHouseholdManage").addEventListener("click",()=>$("householdManageDialog").close());
$("removeHouseholdSelected").addEventListener("click",async()=>{
 const selected=document.querySelector('input[name="householdRemoveChoice"]:checked');if(!selected)return;
 const member=householdManageMembers.find(item=>item.user_id===selected.value);if(!member)return;
 if(!confirm("Remover o participante selecionado do espaço compartilhado? A conta Financeiro360 e a assinatura dele não serão excluídas nem canceladas."))return;
 const button=$("removeHouseholdSelected");button.disabled=true;button.textContent="Removendo…";
 try{
  const {error}=await db.rpc("remove_household_member",{p_household_id:household.id,p_user_id:member.user_id});if(error)throw error;
  $("householdManageDialog").close();toast("Pessoa removida do espaço compartilhado.");await loadHouseholdMembers();
 }catch(err){toast(friendlyError(err));button.disabled=false}
 finally{button.textContent="Remover selecionado"}
});
function openInvite(){if($("inviteOpen")?.disabled||$("inviteOpen2")?.disabled){toast("Não há permissão ou vagas disponíveis para novos convites.");return}$("inviteEmail").value="";message("inviteMessage","");$("inviteDialog").showModal()}
$("inviteOpen").onclick=$("inviteOpen2").onclick=openInvite;$("closeInvite").onclick=$("cancelInvite").onclick=()=>$("inviteDialog").close();
$("inviteForm").addEventListener("submit",async e=>{e.preventDefault();const email=$("inviteEmail").value.trim();try{const {error}=await db.rpc("invite_household_member",{p_household_id:household.id,p_email:email});if(error)throw error;$("inviteDialog").close();toast("Pessoa adicionada ao espaço compartilhado.");await loadHouseholdMembers()}catch(err){message("inviteMessage",friendlyError(err),true)}});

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


const AI_CONSENT_VERSION="2026-12-29-v2";
let aiConsentActive=false;
async function loadAiConsent(){
 const panel=$("aiConsentPanel"),chat=$("aiChatPanel"),status=$("aiModeStatus");
 if(!panel||!chat||!currentUser)return;
 try{
  const {data,error}=await db.from("ai_privacy_consents").select("consent_version,revoked_at").eq("user_id",currentUser.id).maybeSingle();
  if(error)throw error;
  aiConsentActive=!!data&&data.consent_version===AI_CONSENT_VERSION&&!data.revoked_at;
  panel.classList.toggle("hidden",aiConsentActive);chat.classList.toggle("hidden",!aiConsentActive);
  status.textContent=aiConsentActive?"Análise com resumo autorizado":"Autorização necessária";
 }catch(err){
  aiConsentActive=false;panel.classList.remove("hidden");chat.classList.add("hidden");
  status.textContent="Não foi possível verificar a autorização";
  $("aiConsentMessage").textContent="Não foi possível verificar sua autorização. Atualize a página e tente novamente.";
 }
}
$("aiConsentEnable").addEventListener("click",async()=>{
 if(!currentUser)return;
 const button=$("aiConsentEnable");button.disabled=true;$("aiConsentMessage").textContent="Salvando sua autorização nesta conta…";
 try{
  const {error}=await db.from("ai_privacy_consents").upsert({
   user_id:currentUser.id,consent_version:AI_CONSENT_VERSION,consented_at:new Date().toISOString(),revoked_at:null
  },{onConflict:"user_id"});
  if(error)throw error;
  aiMessages=[];await loadAiConsent();renderAiMessages();toast("Autorização ativada nesta conta.");
 }catch(err){$("aiConsentMessage").textContent="Não foi possível salvar a autorização: "+friendlyError(err)}
 finally{button.disabled=false}
});
$("aiRevokeConsent").addEventListener("click",async()=>{
 if(!currentUser||!aiConsentActive)return;
 const button=$("aiRevokeConsent");button.disabled=true;
 try{
  const {error}=await db.from("ai_privacy_consents").update({revoked_at:new Date().toISOString()}).eq("user_id",currentUser.id);
  if(error)throw error;
  aiConsentActive=false;aiMessages=[];await loadAiConsent();toast("Autorização revogada. A IA não consultará novos resumos financeiros.");
 }catch(err){toast("Não foi possível revogar agora: "+friendlyError(err))}
 finally{button.disabled=false}
});
function appendAiFormattedText(container, content){
 const lines=String(content||"").replace(/\r/g,"").split("\n");
 let list=null;
 for(const raw of lines){
  const line=raw.trim();
  if(!line){list=null;container.appendChild(document.createElement("div")).className="ai-space";continue}
  const heading=line.match(/^#{1,3}\s+(.+)$/);
  const bullet=line.match(/^(?:[-•] )(.+)$/);
  const numbered=line.match(/^\d+[.)]\s+(.+)$/);
  if(bullet||numbered){
   if(!list){list=document.createElement("ul");list.className="ai-list";container.appendChild(list)}
   const li=document.createElement("li");appendAiInline(li,(bullet||numbered)[1]);list.appendChild(li);continue;
  }
  list=null;
  const el=document.createElement(heading?"h4":"p");
  if(heading)el.className="ai-response-heading";
  appendAiInline(el,heading?heading[1]:line.replace(/^\*\*(.+)\*\*$/,"$1"));
  container.appendChild(el);
 }
}
function appendAiInline(el,text){
 const parts=String(text).split(/(\*\*[^*]+\*\*)/g);
 for(const part of parts){
  if(part.startsWith("**")&&part.endsWith("**")){const strong=document.createElement("strong");strong.textContent=part.slice(2,-2);el.appendChild(strong)}
  else el.appendChild(document.createTextNode(part.replace(/\*/g,"")));
 }
}
function renderAiGoalPlan(plan){
 const host=$("aiGoalPlan");if(!host)return;
 host.replaceChildren();
 if(!plan){host.classList.add("hidden");return}
 const money=value=>brl(Number(value||0));
 const heading=document.createElement("div");heading.className="ai-goal-plan-heading";
 const title=document.createElement("b");title.textContent="Plano da sua meta";heading.appendChild(title);
 const status=document.createElement("span");status.className="ai-goal-status "+(plan.capacity_status==="capacidade_configurada_suficiente"?"is-ok":"is-attention");
 status.textContent=plan.capacity_status==="capacidade_configurada_suficiente"?"Capacidade individual compatível":"Precisa de complemento";
 heading.appendChild(status);host.appendChild(heading);
 const grid=document.createElement("div");grid.className="ai-goal-plan-grid";
 const deadline=new Date(String(plan.deadline)+"T12:00:00").toLocaleDateString("pt-BR");
 const fields=[
  ["Meta compartilhada",money(plan.target_amount)],
  ["Prazo",deadline],
  ["Aportes restantes",String(plan.months_remaining)+" meses"],
  ["Necessário por mês",money(plan.monthly_required)],
  ["Sua capacidade mensal",money(plan.individual_monthly_capacity)],
  ["Diferença mensal",money(plan.monthly_gap)]
 ];
 for(const [label,value] of fields){const item=document.createElement("div");item.className="ai-goal-metric";const small=document.createElement("small");small.textContent=label;const strong=document.createElement("b");strong.textContent=value;item.append(small,strong);grid.appendChild(item)}
 host.appendChild(grid);
 const note=document.createElement("p");note.className="ai-goal-plan-note";
 note.textContent="A meta pertence ao espaço compartilhado; a capacidade acima considera apenas esta conta. O Financeiro360 ainda não identifica aportes reservados exclusivamente para essa meta, então não calcula um percentual de progresso fictício.";
 host.appendChild(note);host.classList.remove("hidden");
}
async function loadActionPlans(){
 if(!currentUser||!household)return;
 try{
  const {data,error}=await db.from("finance_action_plans").select("id,title,plan_text,status,target_date,outcome_note,created_at,updated_at").eq("user_id",currentUser.id).eq("household_id",household.id).order("updated_at",{ascending:false}).limit(20);
  if(error)throw error;
  actionPlans=data||[];renderActionPlans();
 }catch(err){toast("Não foi possível carregar os planos acompanhados: "+friendlyError(err))}
}
function renderActionPlans(){
 const host=$("actionPlansList");if(!host)return;host.replaceChildren();
 if(!actionPlans.length){const empty=document.createElement("p");empty.className="empty";empty.textContent="Nenhum plano salvo ainda. Gere um plano com o Copiloto e salve para acompanhar a execução.";host.appendChild(empty);return}
 for(const plan of actionPlans){
  const card=document.createElement("article");card.className="action-plan-card";
  const head=document.createElement("div");head.className="action-plan-head";
  const title=document.createElement("b");title.textContent=plan.title;
  const status=document.createElement("span");status.className="action-plan-status "+(plan.status==="completed"?"done":plan.status==="adjusted"?"adjusted":"active");status.textContent=plan.status==="completed"?"Concluído":plan.status==="adjusted"?"Ajustado":"Em andamento";
  head.append(title,status);
  const detail=document.createElement("p");detail.className="action-plan-text";detail.textContent=plan.plan_text;
  const meta=document.createElement("small");meta.className="muted";meta.textContent="Criado em "+new Date(plan.created_at).toLocaleDateString("pt-BR")+(plan.target_date?" · Prazo: "+new Date(plan.target_date+"T12:00:00").toLocaleDateString("pt-BR"):"");
  card.append(head,detail,meta);
  if(plan.outcome_note){const outcome=document.createElement("p");outcome.className="action-plan-outcome";outcome.textContent="Último resultado: "+plan.outcome_note;card.appendChild(outcome)}
  const actions=document.createElement("div");actions.className="action-plan-actions";
  const outcomeBtn=document.createElement("button");outcomeBtn.type="button";outcomeBtn.className="ghost";outcomeBtn.textContent="Registrar resultado";outcomeBtn.addEventListener("click",()=>recordActionPlanOutcome(plan.id,plan.outcome_note||""));
  const statusBtn=document.createElement("button");statusBtn.type="button";statusBtn.className="text-button";statusBtn.textContent=plan.status==="completed"?"Reabrir plano":"Marcar como concluído";statusBtn.addEventListener("click",()=>toggleActionPlanStatus(plan));
  actions.append(outcomeBtn,statusBtn);card.appendChild(actions);host.appendChild(card);
 }
}
async function saveCurrentAiPlan(){
 const assistant=[...aiMessages].reverse().find(x=>x.role==="assistant"),user=[...aiMessages].reverse().find(x=>x.role==="user");
 if(!assistant||!user||!currentUser||!household){toast("Gere uma resposta do Copiloto antes de salvar.");return}
 const title=user.content.replace(/\s+/g," ").trim().slice(0,116)||"Plano do Copiloto Financeiro";
 const button=$("saveAiPlan");button.disabled=true;
 try{
  const {error}=await db.from("finance_action_plans").insert({user_id:currentUser.id,household_id:household.id,title,plan_text:assistant.content,status:"active"});
  if(error)throw error;await loadActionPlans();toast("Plano salvo. Agora você pode registrar os resultados e acompanhar a execução.");
 }catch(err){toast("Não foi possível salvar o plano: "+friendlyError(err))}
 finally{button.disabled=false}
}
async function recordActionPlanOutcome(id,previous){
 const note=prompt("O que aconteceu desde a última atualização? Registre o resultado real, dificuldades ou ajustes:",previous);
 if(note===null)return;
 const clean=note.trim();if(!clean){toast("Escreva um resultado antes de salvar.");return}
 try{const {error}=await db.from("finance_action_plans").update({outcome_note:clean.slice(0,1200),status:"adjusted",updated_at:new Date().toISOString()}).eq("id",id).eq("user_id",currentUser.id);if(error)throw error;await loadActionPlans();toast("Resultado registrado. O Copiloto poderá considerar essa atualização nas próximas análises.");}
 catch(err){toast("Não foi possível registrar o resultado: "+friendlyError(err))}
}
async function toggleActionPlanStatus(plan){
 const completed=plan.status!=="completed";
 try{const {error}=await db.from("finance_action_plans").update({status:completed?"completed":"active",completed_at:completed?new Date().toISOString():null,updated_at:new Date().toISOString()}).eq("id",plan.id).eq("user_id",currentUser.id);if(error)throw error;await loadActionPlans();toast(completed?"Plano concluído.":"Plano reaberto.");}
 catch(err){toast("Não foi possível atualizar o plano: "+friendlyError(err))}
}
$("saveAiPlan").addEventListener("click",saveCurrentAiPlan);
function renderAiMessages(){
 const host=$("aiMessages");host.innerHTML="";
 if(!aiMessages.length){host.innerHTML='<div class="ai-welcome"><div class="ai-avatar">✦</div><div><b>Olá! Sou a IA do Financeiro360.</b><p>Posso analisar seus lançamentos, simular investimentos e acompanhar planos que você decidir salvar. Somente resumos autorizados e atualizações dos planos são enviados ao Google Gemini.</p></div></div>';$("saveAiPlan").hidden=true;return}
 aiMessages.forEach(item=>{const row=document.createElement("div");row.className="ai-message "+(item.role==="user"?"user":"assistant");const bubble=document.createElement("div");bubble.className="ai-bubble";if(item.role==="assistant")appendAiFormattedText(bubble,item.content);else bubble.textContent=item.content;row.appendChild(bubble);host.appendChild(row)});$("saveAiPlan").hidden=!aiMessages.some(x=>x.role==="assistant");host.scrollTop=host.scrollHeight;
}
function formatInvestmentProjection(p){
 if(!p)return "";
 return [
  "SIMULAÇÃO MATEMÁTICA DO FINANCEIRO360",
  "Aporte mensal: "+brl(p.aporte_mensal),
  "Prazo: "+p.meses_de_aporte+" aportes até "+p.prazo,
  "CDI de referência: "+Number(p.cdi_anual_referencia).toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2})+"% a.a. ("+p.referencia_cdi+")",
  "Taxa considerada: "+Number(p.percentual_do_cdi).toLocaleString("pt-BR")+"% do CDI",
  "Total aportado: "+brl(p.total_aportado),
  "Rendimento bruto estimado: "+brl(p.rendimento_bruto_estimado),
  "Patrimônio bruto estimado: "+brl(p.patrimonio_bruto_estimado),
  "Hipótese: "+p.metodologia,
  "Atenção: "+p.ressalvas
 ].join("\n");
}
function calculateScenario(monthly,months,cdiPercent,multiplier){
 const annualRate=Math.pow(1+cdiPercent/100,multiplier)-1;
 const monthlyRate=Math.pow(1+annualRate,1/12)-1;
 let balance=0;
 for(let month=0;month<months;month++)balance=(balance+monthly)*(1+monthlyRate);
 return {balance,contributed:monthly*months,yield:balance-monthly*months,annualRate:annualRate*100};
}
function renderScenarioSimulator(){
 const monthlyEl=$("scenarioMonthly"),monthsEl=$("scenarioMonths"),cdiEl=$("scenarioCdi"),host=$("scenarioResults");
 if(!monthlyEl||!monthsEl||!cdiEl||!host)return;
 if(!monthlyEl.value&&incomeProfile?.monthly_net_income){
  const suggested=Number(incomeProfile.monthly_net_income)*Number(incomeProfile.saving_percentage??20)/100;
  if(suggested>0)monthlyEl.value=suggested.toFixed(2);
 }
 const monthly=Math.max(0,Math.min(10000000,Number(monthlyEl.value)||0));
 const months=Math.max(1,Math.min(600,Math.floor(Number(monthsEl.value)||1)));
 const cdi=Math.max(0,Math.min(100,Number(cdiEl.value)||0));
 const scenarios=[
  {name:"Conservador",multiplier:.90,tag:"Proteção de expectativa",className:"scenario-conservative"},
  {name:"Base",multiplier:1,tag:"Referência de mercado",className:"scenario-base"},
  {name:"Otimista",multiplier:1.15,tag:"Maior rendimento hipotético",className:"scenario-optimistic"}
 ].map(s=>({...s,...calculateScenario(monthly,months,cdi,s.multiplier)}));
 const max=Math.max(1,...scenarios.map(s=>s.balance));
 host.innerHTML=scenarios.map(s=>'<article class="scenario-card '+s.className+'"><div class="scenario-card-top"><div><small>'+s.name+'</small><span>'+s.tag+'</span></div><b>'+Math.round(s.multiplier*100)+'% CDI</b></div><strong class="scenario-value">'+brl(s.balance)+'</strong><div class="scenario-bar"><i style="width:'+Math.max(0,Math.min(100,s.balance/max*100))+'%"></i></div><div class="scenario-breakdown"><div><small>Total aportado</small><b>'+brl(s.contributed)+'</b></div><div><small>Rendimento bruto</small><b>'+brl(s.yield)+'</b></div><div><small>Taxa anual equivalente</small><b>'+s.annualRate.toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2})+'%</b></div></div></article>').join("");
 $("scenarioContribution").textContent="Total aportado: "+brl(monthly*months)+" em "+months+" meses";
}
["scenarioMonthly","scenarioMonths","scenarioCdi"].forEach(id=>{
 const field=$(id);if(field){field.addEventListener("input",renderScenarioSimulator);field.addEventListener("change",renderScenarioSimulator)}
});
async function sendAiMessage(textValue){
 const prompt=String(textValue||"").trim();if(!prompt||!household||!currentUser)return;
 if(!aiConsentActive){toast("Ative a autorização de privacidade antes de conversar com a IA.");return}
 if(prompt.length>1600){toast("A pergunta deve ter até 1.600 caracteres.");return}
 if($("aiSend").disabled)return;
 aiMessages.push({role:"user",content:prompt});$("saveAiPlan").hidden=true;renderAiMessages();$("aiPrompt").value="";$("aiSend").disabled=true;$("aiStatus").textContent="Preparando um resumo seguro dos seus dados…";
 try{
  const history=aiMessages.slice(-9,-1);
  const shouldAttachPlans=/plano|ação|acompanh|resultado|recomend|estrat[eé]gia/i.test(prompt);const plan_context=shouldAttachPlans?actionPlans.slice(0,8).map(p=>({title:p.title,status:p.status,target_date:p.target_date,outcome_note:p.outcome_note,plan_text:p.plan_text.slice(0,1800)})):[];const {data,error}=await db.functions.invoke("financeiro360-ai",{body:{message:prompt,history,plan_context}});
  if(error)throw error;
  let answer=String(data?.answer||"Não consegui formular uma resposta agora.");if(data?.investment_projection)answer+="\n\n"+formatInvestmentProjection(data.investment_projection);aiGoalPlan=data?.goal_plan||null;renderAiGoalPlan(aiGoalPlan);
  aiMessages.push({role:"assistant",content:answer});renderAiMessages();$("aiStatus").textContent="Análise concluída com resumos minimizados da sua conta.";
 }catch(err){
  let detail=friendlyError(err);
  try{
   const response=err?.context;
   if(response&&typeof response.clone==="function"){
    const payload=await response.clone().json();
    if(payload?.error)detail=String(payload.error);
   }
  }catch(_){}
  $("aiStatus").textContent="Não foi possível consultar a IA: "+detail;
  aiMessages.push({role:"assistant",content:"Não consegui concluir essa consulta. "+detail});renderAiMessages();
 }finally{$("aiSend").disabled=false;$("aiPrompt").focus()}
}
$("aiChatForm").addEventListener("submit",e=>{e.preventDefault();sendAiMessage($("aiPrompt").value)});
$("aiClear").addEventListener("click",()=>{aiMessages=[];renderAiMessages();$("aiStatus").textContent="Nova conversa iniciada."});
document.querySelectorAll("[data-ai-prompt]").forEach(btn=>btn.addEventListener("click",()=>{const value=btn.dataset.aiPrompt;$("aiPrompt").value=value;sendAiMessage(value)}));

setupAnalyticsConsent();
boot();
