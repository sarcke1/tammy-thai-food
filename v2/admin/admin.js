import { supabase } from '../js/supabase.js';

const loginPanel=document.querySelector('#login-panel'),dashboard=document.querySelector('#dashboard'),loginForm=document.querySelector('#login-form'),loginStatus=document.querySelector('#login-status'),logoutButton=document.querySelector('#logout'),openingTab=document.querySelector('#opening-tab'),openingPanel=document.querySelector('#opening-panel'),ordersEl=document.querySelector('#orders'),refreshInfo=document.querySelector('#refresh-info'),viewTabs=document.querySelectorAll('.view-tab'),enableSoundButton=document.querySelector('#enable-sound'),alertStatus=document.querySelector('#alert-status');
let currentView='active',allOrders=[],loading=false,firstLoad=true,knownOrderIds=new Set(),audioContext=null,audioEnabled=false,refreshTimer=null;
const checklistKey='tammy-kitchen-checklist';

function showDashboard(){loginPanel.classList.add('hidden');dashboard.classList.remove('hidden');logoutButton.classList.remove('hidden');document.querySelector('#slots-tab')?.classList.remove('hidden');document.querySelector('#availability-tab')?.classList.remove('hidden');document.querySelector('#haccp-tab')?.classList.remove('hidden');document.querySelector('#accounting-tab')?.classList.remove('hidden');openingPanel?.classList.add('hidden');loadOrders();startAutoRefresh();}
function showLogin(){loginPanel.classList.remove('hidden');dashboard.classList.add('hidden');logoutButton.classList.add('hidden');document.querySelector('#slots-tab')?.classList.add('hidden');document.querySelector('#availability-tab')?.classList.add('hidden');document.querySelector('#haccp-tab')?.classList.add('hidden');document.querySelector('#accounting-tab')?.classList.add('hidden');document.querySelector('#accounting-panel')?.classList.add('hidden');openingPanel?.classList.add('hidden');document.querySelector('#availability-panel')?.classList.add('hidden');if(refreshTimer){clearInterval(refreshTimer);refreshTimer=null;}}
function escapeHtml(v){return String(v??'').replace(/[&<>'\"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','\"':'&quot;'}[c]));}
function statusLabel(s){return({pending_payment:'En attente de paiement',paid:'Payée',confirmed:'En cuisine',preparing:'En cuisine',ready:'En attente de retrait',completed:'Archivée',cancelled:'Annulée'})[s]||s;}
function nextAction(s){return({pending_payment:['paid','Marquer comme payée'],paid:['enqueue','Mettre en cuisine'],confirmed:['noop','En cuisine'],preparing:null,ready:['completed','Retirer / archiver']})[s]||null;}
function formatMoney(v){return Number(v||0).toLocaleString('fr-FR',{style:'currency',currency:'EUR'});}
function getChecklist(){try{return JSON.parse(localStorage.getItem(checklistKey)||'{}');}catch{return{};}}
function setChecklist(d){localStorage.setItem(checklistKey,JSON.stringify(d));}
function isChecked(id,i){return Boolean(getChecklist()[id]?.includes(i));}
function updateChecklist(id,i,checked){const d=getChecklist(),list=new Set(d[id]||[]);checked?list.add(i):list.delete(i);d[id]=[...list];setChecklist(d);}
function allChecked(o){return(o.order_items||[]).length>0&&o.order_items.every((_,i)=>isChecked(o.id,i));}function extractProtein(note){
  const m=String(note||'').match(/Viande\s*:\s*([^—]+)/i);
  return m?m[1].trim():'';
}
function extractSauce(note){
  const m=String(note||'').match(/Sauce\s*:\s*(Sauce (?:non pimentée|pimentée))/i);
  return m?m[1]:'';
}
function groupOrderItems(items){
  const groups=new Map();
  (items||[]).forEach(it=>{
    const quantity=Number(it.quantity)||0;
    const unitPrice=Number(it.unit_price)||0;
    const lineTotal=Number(it.line_total ?? (unitPrice*quantity))||0;
    const protein=extractProtein(it.customer_note);
    const sauce=extractSauce(it.customer_note);
    const key=[String(it.product_name||''),Number(it.spice_level)||0,protein,sauce].join('||');
    if(!groups.has(key)){
      groups.set(key,{
        product_name:it.product_name,
        quantity:0,
        paid_quantity:0,
        included_quantity:0,
        line_total:0,
        unit_price:unitPrice,
        spice_level:Number(it.spice_level)||0,
        protein,
        sauce
      });
    }
    const g=groups.get(key);
    g.quantity+=quantity;
    g.line_total+=lineTotal;
    if(unitPrice===0) g.included_quantity+=quantity;
    else g.paid_quantity+=quantity;
  });
  return [...groups.values()];
}

async function activateAudio(){
  if(audioEnabled){
    audioEnabled=false;
    enableSoundButton.textContent='Activer le son';
    enableSoundButton.disabled=false;
    alertStatus.textContent='Alertes sonores désactivées';
    return;
  }
  enableSoundButton.disabled=true;
  enableSoundButton.textContent='Activation…';
  alertStatus.textContent='Activation du son…';
  try{
    const AudioCtor=window.AudioContext||window.webkitAudioContext;
    if(!AudioCtor)throw new Error('AudioContext non supporté par ce navigateur');
    audioContext=audioContext||new AudioCtor();
    if(audioContext.state==='suspended'){
      const resumePromise=audioContext.resume();
      await Promise.race([resumePromise,new Promise((_,reject)=>setTimeout(()=>reject(new Error('Le navigateur bloque l’accès audio')),1500))]);
    }
    if(audioContext.state!=='running')throw new Error('Le navigateur a refusé l’activation audio');
    audioEnabled=true;
    enableSoundButton.textContent='Désactiver le son';
    enableSoundButton.disabled=false;
    alertStatus.textContent='Alertes sonores activées';
    playNotificationSound(false);
  }catch(error){
    console.error('Audio activation error:',error);
    audioEnabled=false;
    enableSoundButton.textContent='Activer le son';
    enableSoundButton.disabled=false;
    alertStatus.textContent='Son indisponible : '+error.message;
  }
}

async function playNotificationSound(repeat=true){
  if(!audioContext||!audioEnabled)return;
  try{
    if(audioContext.state==='suspended'){
      const resumePromise=audioContext.resume();
      await Promise.race([resumePromise,new Promise((_,reject)=>setTimeout(()=>reject(new Error('Audio suspendu')),1500))]);
    }
    if(audioContext.state!=='running')return;
    const beep=()=>{
      const now=audioContext.currentTime;
      const osc=audioContext.createOscillator();
      const gain=audioContext.createGain();
      osc.type='sine';
      osc.frequency.setValueAtTime(880,now);
      gain.gain.setValueAtTime(0.0001,now);
      gain.gain.exponentialRampToValueAtTime(0.35,now+0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001,now+0.45);
      osc.connect(gain);
      gain.connect(audioContext.destination);
      osc.start(now);
      osc.stop(now+0.5);
    };
    beep();
    if(repeat){setTimeout(beep,550);setTimeout(beep,1100);}
  }catch(error){console.error('Notification sound error:',error);}
}
function startAutoRefresh(){if(refreshTimer)return;refreshTimer=setInterval(()=>loadOrders(true),5000);}

async function enqueueOrder(orderId){
  const { data: existing, error: queueReadError } = await supabase.from('kitchen_queue').select('id').eq('order_id', orderId).maybeSingle();
  if (queueReadError) { alert('Erreur de vérification de la file cuisine : ' + queueReadError.message); return false; }

  if (!existing) {
    const { data: last, error: lastError } = await supabase.from('kitchen_queue').select('queue_position').order('queue_position', { ascending: false }).limit(1).maybeSingle();
    if (lastError) { alert('Erreur de lecture de la file cuisine : ' + lastError.message); return false; }

    const position = (last?.queue_position || 0) + 1;
    const { error: insertError } = await supabase.from('kitchen_queue').insert({ order_id: orderId, queue_position: position, status: 'in_progress' });
    if (insertError) { alert('Erreur d’ajout à la file cuisine : ' + insertError.message); return false; }
  }

  const { data: updatedOrder, error: updateError } = await supabase.from('orders').update({ status: 'preparing' }).eq('id', orderId).select('id,status').maybeSingle();
  if (updateError) { alert('Commande ajoutée à la file, mais erreur de mise à jour du statut : ' + updateError.message); return false; }
  if (!updatedOrder || updatedOrder.status !== 'preparing') {
    alert('La base n’a confirmé aucune mise à jour du statut. Vérifiez les droits administrateur et les règles RLS Supabase.');
    return false;
  }
  return true;
}
async function changeOrderStatus(id,status){if(status==='noop')return;if(status==='enqueue'){if(await enqueueOrder(id))await loadOrders();return;}const{data:q}=await supabase.from('kitchen_queue').select('id').eq('order_id',id).maybeSingle();const updates={status};if(status==='paid')updates.payment_status='paid';const{error}=await supabase.from('orders').update(updates).eq('id',id);if(error){alert('Erreur de mise à jour : '+error.message);return;}if(q){if(status==='ready')await supabase.from('kitchen_queue').update({status:'completed'}).eq('id',q.id);if(status==='completed')await supabase.from('kitchen_queue').delete().eq('id',q.id);}await loadOrders();}
function kitchenItemLabel(name,quantity){const n=Number(quantity)||0;const value=String(name||'');const unit= value.toLocaleLowerCase('fr-FR').startsWith('nems maison')?'nem':value.toLocaleLowerCase('fr-FR').startsWith('rouleau de printemps')?'rouleau de printemps':value.toLocaleLowerCase('fr-FR').startsWith('brochette de filet de poulet satay')?'brochette de filet de poulet satay':value;return ['nem','rouleau de printemps','brochette de filet de poulet satay'].includes(unit)?`${n} ${unit}${n>1&&unit==='nem'?'s':n>1&&unit==='rouleau de printemps'?'s':n>1?'s':''}`:`${escapeHtml(value)} × ${n}`;}
function ricePortionCount(o){const riceNames=['Pad Kra Pao au bœuf','Chicken Massena','Sauté de poulet aux noix de cajou','Bœuf sauté sauce huître','Tom kha kai','Salade thaïe de viande hachée aux herbes fraîches','Soupe de curry rouge','Soupe de curry vert'];return(o.order_items||[]).reduce((sum,it)=>sum+(riceNames.includes(String(it.product_name||''))?(Number(it.quantity)||0):0),0);}
function renderChecklist(o){if(!['preparing','confirmed'].includes(o.status))return '';const items=groupOrderItems(o.order_items||[]),count=items.filter((_,i)=>isChecked(o.id,i)).length,rice=ricePortionCount(o);return `${rice?`<div class="rice-prep-summary"><strong>🍚 Riz à préparer : ${rice} portion${rice>1?'s':''}</strong></div>`:''}<div class="kitchen-checklist"><div class="checklist-title">Préparation : ${count}/${items.length} lignes préparées</div>${items.map((it,i)=>`<label class="checklist-item"><input type="checkbox" data-check-order="${o.id}" data-check-index="${i}" ${isChecked(o.id,i)?'checked':''}><span>${kitchenItemLabel(it.product_name,it.quantity)}${it.included_quantity?` (${it.paid_quantity} payants + ${it.included_quantity} inclus)`:''}${it.protein?` — ${escapeHtml(it.protein)}`:''} — ${it.sauce || (it.spice_level===0?'Sans piment':'Niveau '+it.spice_level)}</span></label>`).join('')}</div>${items.length>0&&items.every((_,i)=>isChecked(o.id,i))?`<button type="button" class="order-action primary" data-order-id="${o.id}" data-next-status="ready">Sac complet — en attente du client</button>`:''}`;}
function matchesView(o){if(currentView==='archive')return['completed','cancelled'].includes(o.status);if(currentView==='kitchen')return['preparing','confirmed'].includes(o.status);if(currentView==='pickup')return o.status==='ready';return!['completed','cancelled','preparing','confirmed','ready'].includes(o.status);}
function comparePickupOrder(a,b){
  const dateA=a.pickup_date||'9999-12-31',dateB=b.pickup_date||'9999-12-31';
  if(dateA!==dateB)return dateA.localeCompare(dateB);
  const timeA=String(a.pickup_time||'12:00:00').slice(0,8),timeB=String(b.pickup_time||'12:00:00').slice(0,8);
  if(timeA!==timeB)return timeA.localeCompare(timeB);
  const createdA=Date.parse(a.created_at)||0,createdB=Date.parse(b.created_at)||0;
  if(createdA!==createdB)return createdA-createdB;
  return Number(a.order_number||0)-Number(b.order_number||0);
}
function renderOrders(){const visible=allOrders.filter(matchesView).sort((a,b)=>currentView==='archive'?Number(b.order_number||0)-Number(a.order_number||0):comparePickupOrder(a,b)),activeCount=allOrders.filter(o=>!['completed','cancelled','preparing','confirmed','ready'].includes(o.status)).length,kitchenCount=allOrders.filter(o=>['preparing','confirmed'].includes(o.status)).length,pickupCount=allOrders.filter(o=>o.status==='ready').length,archiveCount=allOrders.filter(o=>['completed','cancelled'].includes(o.status)).length;viewTabs.forEach(t=>{t.textContent=t.dataset.view==='active'?`En cours (${activeCount})`:t.dataset.view==='kitchen'?`En cuisine (${kitchenCount})`:t.dataset.view==='pickup'?`En attente de retrait (${pickupCount})`:`Archives (${archiveCount})`;t.classList.toggle('active',t.dataset.view===currentView);});if(!visible.length){ordersEl.innerHTML=`<div class="empty">${currentView==='archive'?'Aucune commande archivée.':currentView==='kitchen'?'Aucune commande en cuisine.':currentView==='pickup'?'Aucune commande en attente de retrait.':'Aucune commande en cours.'}`;return;}ordersEl.innerHTML=visible.map(o=>{const action=nextAction(o.status),queue=Array.isArray(o.kitchen_queue)?o.kitchen_queue[0]:o.kitchen_queue,pos=queue?.queue_position,actionHtml=action&&action[0]!=='noop'?`<button type="button" class="order-action primary" data-order-id="${o.id}" data-next-status="${action[0]}">${action[1]}</button>`:'';const cardClass=['confirmed','preparing','ready'].includes(o.status)?' in-kitchen':'';const archived=['completed','cancelled'].includes(o.status);return `<article class="order-card${cardClass}${archived?' archived':''}"><div class="order-top"><div><div class="order-number">Commande n°${o.order_number}${pos?`<span class="queue-position">File #${pos}</span>`:''}</div><span class="channel-badge">${o.sales_channel==='public'?'Client public':'Collègue'}</span><div class="order-meta">${escapeHtml(o.customer_first_name)} ${escapeHtml(o.customer_last_name)}<br>${escapeHtml(o.customer_phone||'')} · ${escapeHtml(o.customer_email||'')}<br>${new Date(o.created_at).toLocaleString('fr-FR')}${o.pickup_date?`<br>Retrait prévu : ${escapeHtml(new Date(o.pickup_date+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'}))}${o.pickup_time?' à '+escapeHtml(String(o.pickup_time).slice(0,5)):' (midi)'}`:''}</div></div><span class="badge">${escapeHtml(statusLabel(o.status))}</span></div><ul class="items">${groupOrderItems(o.order_items||[]).map(it=>`<li><div><div class="item-name">${escapeHtml(it.product_name)} × ${it.quantity}${it.included_quantity?` — ${it.paid_quantity} payants + ${it.included_quantity} inclus`:``}</div><div class="item-detail">${it.protein?`Viande : ${escapeHtml(it.protein)} · `:``}${it.spice_level===0?'Sans piment':'Niveau '+it.spice_level}</div></div><span>${formatMoney(it.line_total)}</span></li>`).join('')}</ul>${renderChecklist(o)}<div class="order-bottom"><span>Temps estimé : ${o.estimated_preparation_minutes||0} min</span><strong>${formatMoney(o.total)}</strong></div>${actionHtml}</article>`;}).join('');ordersEl.querySelectorAll('[data-check-order]').forEach(i=>i.addEventListener('change',()=>{updateChecklist(i.dataset.checkOrder,Number(i.dataset.checkIndex),i.checked);renderOrders();}));ordersEl.querySelectorAll('.order-action').forEach(b=>b.addEventListener('click',async()=>{b.disabled=true;b.textContent='Mise à jour…';await changeOrderStatus(b.dataset.orderId,b.dataset.nextStatus);}));}

async function loadOrders(silent=false){if(loading)return;loading=true;const{data,error}=await supabase.from('orders').select('id,order_number,sales_channel,status,total,payment_status,customer_first_name,customer_last_name,customer_email,customer_phone,pickup_date,pickup_time,estimated_preparation_minutes,created_at,order_items(product_name,quantity,unit_price,line_total,spice_level,customer_note),kitchen_queue(queue_position,status)').order('created_at',{ascending:false});loading=false;if(error){if(!silent){ordersEl.innerHTML=`<div class="empty">Erreur : ${escapeHtml(error.message)}</div>`;refreshInfo.textContent='Erreur';}return;}const incoming=data||[];if(!firstLoad){const newOrders=incoming.filter(o=>!knownOrderIds.has(o.id));if(newOrders.length){playNotificationSound(true);alertStatus.textContent=`${newOrders.length} nouvelle commande${newOrders.length>1?'s':''} détectée${newOrders.length>1?'s':''}`;}}knownOrderIds=new Set(incoming.map(o=>o.id));firstLoad=false;allOrders=incoming;refreshInfo.textContent=`${allOrders.length} commande(s) — actualisation automatique toutes les 5 s — ${new Date().toLocaleTimeString('fr-FR')}`;renderOrders();}


const openingDays=[{value:1,label:'Lundi'},{value:2,label:'Mardi'},{value:3,label:'Mercredi'},{value:4,label:'Jeudi'},{value:5,label:'Vendredi'},{value:6,label:'Samedi'},{value:0,label:'Dimanche'}];
const openingStatus=document.querySelector('#opening-status');
const openingCalendar=document.querySelector('#opening-calendar');
let openingRows=[];

function renderOpeningHours(){
  if(!openingCalendar)return;
  openingCalendar.innerHTML=`<div class="opening-grid"><div class="opening-heading">Jour</div><div class="opening-heading">Midi</div><div class="opening-heading">Soir</div>${openingDays.map(day=>{
    const lunch=openingRows.find(row=>row.day_of_week===day.value&&row.service_period==='midi');
    const dinner=openingRows.find(row=>row.day_of_week===day.value&&row.service_period==='soir');
    return `<div class="opening-day">${day.label}</div>
      <label class="opening-choice"><input type="checkbox" data-opening-day="${day.value}" data-opening-period="midi" ${lunch?.is_open?'checked':''} ${!lunch?'disabled':''}><span class="sr-only">Midi ${day.label}</span></label>
      <label class="opening-choice"><input type="checkbox" data-opening-day="${day.value}" data-opening-period="soir" ${dinner?.is_open?'checked':''} ${!dinner?'disabled':''}><span class="sr-only">Soir ${day.label}</span></label>`;
  }).join('')}</div>`;
  openingCalendar.querySelectorAll('input[data-opening-day]').forEach(input=>input.addEventListener('change',()=>saveOpeningHour(input)));
}

async function loadOpeningHours(){
  if(!openingCalendar)return;
  openingStatus.textContent='Chargement des horaires…';
  const{data,error}=await supabase.from('weekly_opening_hours').select('id,day_of_week,service_period,is_open').order('day_of_week');
  if(error){openingStatus.textContent='Erreur de chargement : '+error.message;openingCalendar.innerHTML='';return;}
  openingRows=data||[];
  renderOpeningHours();
  openingStatus.textContent='Horaires enregistrés. Cochez les services ouverts.';
}

async function saveOpeningHour(input){
  const day=Number(input.dataset.openingDay),period=input.dataset.openingPeriod;
  const row=openingRows.find(item=>item.day_of_week===day&&item.service_period===period);
  if(!row)return;
  const previous=row.is_open,next=input.checked;
  input.disabled=true;
  openingStatus.textContent='Enregistrement…';
  const{data,error}=await supabase.from('weekly_opening_hours').update({is_open:next,updated_at:new Date().toISOString()}).eq('id',row.id).select('id,is_open').maybeSingle();
  input.disabled=false;
  if(error||!data){
    input.checked=previous;
    openingStatus.textContent='Erreur : '+(error?.message||'aucune ligne mise à jour');
    return;
  }
  row.is_open=data.is_open;
  openingStatus.textContent='Enregistré : '+openingDays.find(d=>d.value===day).label+' — '+period;
}

viewTabs.forEach(t=>t.addEventListener('click',()=>{currentView=t.dataset.view;openingPanel?.classList.add('hidden');ordersEl.classList.remove('hidden');document.querySelector('.view-tabs').classList.remove('hidden');document.querySelector('.toolbar').classList.remove('hidden');renderOrders();}));

// HACCP : ouverture gérée ici pour garantir que le bouton réagit même si le module est chargé après l'administration.
document.querySelector('#haccp-tab')?.addEventListener('click',()=>{
  const haccpPanel=document.querySelector('#haccp-panel');
  if(!haccpPanel)return;
  const opening=haccpPanel.classList.contains('hidden');
  haccpPanel.classList.toggle('hidden',!opening);
  document.querySelector('#opening-panel')?.classList.add('hidden');
  document.querySelector('#slots-panel')?.classList.add('hidden');
  document.querySelector('#availability-panel')?.classList.add('hidden');
  document.querySelector('#orders')?.classList.toggle('hidden',opening);
  document.querySelector('.view-tabs')?.classList.toggle('hidden',opening);
  document.querySelector('.toolbar')?.classList.toggle('hidden',opening);
  document.querySelector('#haccp-tab')?.setAttribute('aria-pressed',String(opening));
  if(opening)window.dispatchEvent(new CustomEvent('tammy:haccp-open'));
});


loginForm.addEventListener('submit',async e=>{e.preventDefault();loginStatus.textContent='Connexion…';const{error}=await supabase.auth.signInWithPassword({email:document.querySelector('#email').value,password:document.querySelector('#password').value});if(error){loginStatus.textContent='Erreur : '+error.message;return;}loginStatus.textContent='';showDashboard();});
logoutButton.addEventListener('click',async()=>{await supabase.auth.signOut();showLogin();});
document.querySelector('#refresh').addEventListener('click',()=>loadOrders());
enableSoundButton.onclick=()=>{void activateAudio();};
const{data:{session}}=await supabase.auth.getSession();if(session)showDashboard();else showLogin();


// Comptabilité — module séparé, sans modifier le cycle de vie des commandes.
document.querySelector('#accounting-tab')?.addEventListener('click',()=>{
  const panel=document.querySelector('#accounting-panel');
  if(!panel)return;
  const opening=panel.classList.contains('hidden');
  panel.classList.toggle('hidden',!opening);
  document.querySelector('#haccp-panel')?.classList.add('hidden');
  document.querySelector('#opening-panel')?.classList.add('hidden');
  document.querySelector('#slots-panel')?.classList.add('hidden');
  document.querySelector('#availability-panel')?.classList.add('hidden');
  document.querySelector('#orders')?.classList.toggle('hidden',opening);
  document.querySelector('.view-tabs')?.classList.toggle('hidden',opening);
  document.querySelector('.toolbar')?.classList.toggle('hidden',opening);
  document.querySelector('#accounting-tab')?.setAttribute('aria-pressed',String(opening));
  if(opening)window.dispatchEvent(new CustomEvent('tammy:accounting-open'));
});

document.querySelectorAll('.view-tab').forEach(button=>button.addEventListener('click',()=>{
  document.querySelector('#accounting-panel')?.classList.add('hidden');
  document.querySelector('#accounting-tab')?.setAttribute('aria-pressed','false');
}));
['#slots-tab','#availability-tab','#haccp-tab'].forEach(selector=>{
  document.querySelector(selector)?.addEventListener('click',()=>{
    document.querySelector('#accounting-panel')?.classList.add('hidden');
    document.querySelector('#accounting-tab')?.setAttribute('aria-pressed','false');
  });
});
