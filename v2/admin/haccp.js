import { supabase } from '../js/supabase.js';

const $ = s => document.querySelector(s);
const panel = $('#haccp-panel');
const statusEl = $('#haccp-status');
const recordEl = $('#haccp-record-content');
const consultEl = $('#haccp-consult-content');

let equipment = [];
let currentMode = 'record';
let currentRecordSection = 'temperatures';
let currentConsultSection = 'temperatures';
let cleaningTasks = [];
let cleaningTasksLoaded = false;
let cleaningTasksLoading = false;
const CLEANING_TASKS = [
 {id:'plans_inox',name:'Plans de travail et surfaces inox',frequency:'Après chaque utilisation',cycle:'each',days:0,method:'Retirer les denrées et résidus, nettoyer, rincer si demandé par la notice, désinfecter selon la notice, respecter le temps de contact et laisser sécher.'},
 {id:'ustensiles',name:'Ustensiles, couteaux, planches et petits matériels',frequency:'Après chaque utilisation',cycle:'each',days:0,method:'Démonter les éléments amovibles si nécessaire, retirer les résidus, laver, rincer, désinfecter selon la notice et sécher.'},
 {id:'wok_cuisson',name:'Wok, plaques et surfaces de cuisson',frequency:'Après chaque service',cycle:'service',days:0,method:'Mettre hors tension et laisser refroidir en sécurité, retirer les résidus et graisses, nettoyer sans immerger les éléments électriques.'},
 {id:'plonge',name:'Bac de plonge et égouttoir',frequency:'Après chaque service',cycle:'service',days:0,method:'Retirer les déchets, nettoyer les surfaces et robinets, rincer et laisser sécher.'},
 {id:'lave_mains',name:'Lave-mains et points de contact',frequency:'Après chaque service',cycle:'service',days:0,method:'Nettoyer et désinfecter le lave-mains, robinet et commandes. Réapprovisionner savon et essuie-mains.'},
 {id:'sol',name:'Sol, plinthes et évacuation accessible',frequency:'Après chaque service',cycle:'service',days:0,method:'Évacuer les déchets, dégraisser, brosser, rincer si prévu par la notice et évacuer l’eau. Ne pas projeter sur les denrées.'},
 {id:'poubelles',name:'Poubelles et couvercles',frequency:'Après chaque service',cycle:'service',days:0,method:'Retirer les sacs, éliminer les déchets, nettoyer puis désinfecter selon la notice et remettre un sac propre.'},
 {id:'bac_graisse',name:'Bac à graisse / récipient de déchets gras',frequency:'Après chaque service',cycle:'service',days:0,method:'Se protéger, retirer les déchets, nettoyer le bac et le remettre propre et sec.'},
 {id:'poignees',name:'Poignées, portes, interrupteurs et commandes',frequency:'Chaque jour',cycle:'daily',days:1,method:'Nettoyer puis désinfecter les points de contact. Pour les prises et éléments électriques, utiliser uniquement une méthode adaptée, sans pulvérisation.'},
 {id:'frigo',name:'Réfrigérateur : étagères, parois et poignées',frequency:'Chaque semaine et si souillure',cycle:'weekly',days:7,method:'Protéger et déplacer les denrées au froid, nettoyer les surfaces, rincer si requis, sécher et remettre les denrées rapidement. Contrôler l’état des joints.'},
 {id:'congelateur',name:'Congélateur : poignées, tiroirs et surfaces accessibles',frequency:'Chaque semaine et si souillure',cycle:'weekly',days:7,method:'Contrôler l’absence de souillure, nettoyer les surfaces accessibles selon la notice sans laisser remonter les produits en température.'},
 {id:'stockage',name:'Étagères, bacs et réserve sèche',frequency:'Chaque semaine',cycle:'weekly',days:7,method:'Retirer les produits, nettoyer les étagères et bacs, sécher avant remise en place et vérifier l’absence de nuisibles.'},
 {id:'murs',name:'Murs, plinthes et surfaces verticales',frequency:'Chaque semaine et si souillure',cycle:'weekly',days:7,method:'Nettoyer du haut vers le bas, rincer si la notice le demande et laisser sécher.'},
 {id:'hotte_filtres',name:'Hotte, filtres et surfaces extérieures',frequency:'Chaque semaine / selon encrassement',cycle:'weekly',days:7,method:'Mettre l’équipement à l’arrêt et suivre la notice du fabricant. Dégraisser les filtres démontables selon leur compatibilité.'},
 {id:'portes_approfondi',name:'Portes, encadrements et surfaces difficiles',frequency:'Chaque mois',cycle:'monthly',days:30,method:'Nettoyage approfondi des zones peu accessibles et vérification de leur état.'}
];

const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
}[char]));
const localDate = value => new Date(value).toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short'});
const temp = value => value === null || value === undefined || value === ''
  ? '—'
  : Number(value).toLocaleString('fr-FR',{minimumFractionDigits:1,maximumFractionDigits:1})+' °C';
const today = () => new Date().toISOString().slice(0,10);

function status(message, error=false){
  if(!statusEl) return;
  statusEl.textContent = message;
  statusEl.classList.toggle('error', error);
}

function field(name,label,type='text',attrs=''){
  return '<label>'+label+'<input name="'+name+'" type="'+type+'" '+attrs+'></label>';
}

function textarea(name,label,required=false){
  return '<label>'+label+'<textarea name="'+name+'" rows="3" '+(required?'required':'')+'></textarea></label>';
}

function formCard(title, body){
  return '<article class="haccp-form-card"><h3>'+title+'</h3><form class="haccp-form" novalidate>'+body+'<button type="submit" class="primary">Enregistrer</button></form></article>';
}

function setMode(mode){
  currentMode = mode;
  $('#haccp-record')?.classList.toggle('hidden', mode !== 'record');
  $('#haccp-consult')?.classList.toggle('hidden', mode !== 'consult');
  panel?.querySelectorAll('[data-haccp-mode]').forEach(button => {
    button.classList.toggle('active', button.dataset.haccpMode === mode);
  });
  if(mode === 'record') renderRecord(currentRecordSection);
  else loadConsult(currentConsultSection);
}

function renderRecord(section){
  currentRecordSection = section;
  if(!recordEl) return;

  if(section === 'temperatures'){
    if(!equipment.length){
      recordEl.innerHTML = '<div class="availability-empty">Chargement des équipements…</div>';
      loadEquipment().then(() => renderRecord('temperatures'));
      return;
    }
    recordEl.innerHTML = equipment.map(eq => formCard(
      '🌡️ '+esc(eq.name),
      '<input type="hidden" name="equipment_id" value="'+esc(eq.id)+'">'+
      '<p>Plage conforme : '+temp(eq.min_temperature_c)+' à '+temp(eq.max_temperature_c)+'</p>'+
      field('temperature','Température relevée','text','required placeholder="Ex. 3,2 ou -18,4" inputmode="text" autocomplete="off"')+
      textarea('corrective_action','Action corrective — obligatoire si non conforme')+
      textarea('notes','Observation facultative')
    )).join('');
  }



  if(section === 'cleaning'){
    if(!cleaningTasksLoaded){
      recordEl.innerHTML = '<div class="availability-empty">Chargement du plan de nettoyage…</div>';
      if(!cleaningTasksLoading){
        cleaningTasksLoading = true;
        loadCleaningTasks().then(() => {
          cleaningTasksLoaded = true;
          if(currentRecordSection === 'cleaning') renderRecord('cleaning');
        }).catch(error => status('Impossible de charger le plan de nettoyage : '+error.message,true))
          .finally(() => { cleaningTasksLoading = false; });
      }
      return;
    }
    recordEl.innerHTML = '<article class="haccp-form-card"><h3>🧹 Registre de nettoyage et désinfection</h3><p>Choisis le service, coche uniquement les opérations réellement effectuées puis renseigne le produit et les paramètres conformément à sa fiche technique.</p>'+
      '<label>Service<select id="cleaning-service"><option value="end_day">Fin de journée</option><option value="before_open">Avant ouverture</option><option value="lunch">Après le service du midi</option><option value="dinner">Après le service du soir</option></select></label>'+
      '<div class="cleaning-task-groups">'+(cleaningTasks.length ? cleaningTasks.map(task=>'<label class="haccp-check haccp-clean-task" data-clean-cycle="'+esc(task.cycle)+'"><input type="checkbox" name="clean_task" value="'+esc(task.id)+'"> <span><strong>'+esc(task.name)+'</strong><small>'+esc(task.frequency)+' · '+esc(task.method)+'</small><small>'+(task.last_done?'Dernière réalisation conforme : '+esc(task.last_done):'Aucune réalisation conforme enregistrée')+'</small></span></label>').join('') : '<p>Aucune tâche due pour ce service.</p>')+'</div>'+
      (cleaningTasks.length ? '<label>Personne ayant effectué le nettoyage<input name="performed_by" required placeholder="Nom / initiales"></label><label>Produit utilisé<input name="product_used" required placeholder="Nom exact du produit"></label><label>Dilution / dosage indiqué sur la notice<input name="dilution" placeholder="Ex. dilution fabricant ou prêt à l’emploi"></label><label>Temps de contact (minutes)<input name="contact_time_minutes" type="number" min="0" step="0.5" placeholder="Selon la notice"></label><label>Résultat du contrôle<select name="result"><option value="done">Nettoyage réalisé et conforme</option><option value="nonconforming">Problème constaté après nettoyage</option><option value="not_done">Tâche non réalisée</option></select></label><label>Action corrective / motif si non conforme ou non réalisé<textarea name="corrective_action" rows="2"></textarea></label><label>Vérifié par (facultatif)<input name="verified_by"></label><label>Observations<textarea name="notes" rows="2"></textarea></label><p class="opening-help">Ne mélange jamais les produits. Respecte la dilution, le rinçage éventuel, les surfaces compatibles et le temps de contact de la notice. Conserve les fiches techniques et FDS des produits. Ne renseigne pas une durée générique si elle n’est pas indiquée par le fabricant.</p><button type="button" id="haccp-cleaning-save" class="primary">Enregistrer les tâches cochées</button>' : '')+'</article>';
  }

  if(section === 'receipts'){
    recordEl.innerHTML = formCard('📦 Réception des marchandises',
      '<p>Une réception crée un numéro automatique et un historique de lot.</p>'+
      field('supplier','Fournisseur','text','required')+
      field('product_name','Produit reçu','text','required')+
      field('lot_number','Numéro de lot','text')+
      field('expiry_date','DLC / DDM','date')+
      '<label>Type de produit<select name="product_temperature_type"><option value="ambient">Produit à température ambiante</option><option value="chilled">Produit réfrigéré</option><option value="frozen">Produit surgelé</option></select></label>'+
      field('temperature_c','Température à réception (°C)','text','inputmode="text" placeholder="Uniquement pour les produits réfrigérés/surgelés"')+
      '<label class="haccp-check"><input type="checkbox" name="packaging_conforming" checked> Emballage conforme</label>'+
      '<label class="haccp-check"><input type="checkbox" name="is_conforming" checked> Réception conforme</label>'+
      textarea('corrective_action','Action corrective')+
      '<label>Photo obligatoire de l’emballage et de son étiquette (DLC/DDM et lot visibles)<input name="photos" type="file" accept="image/*" capture="environment" required></label>'+
      '<p>La photo doit permettre de retrouver le produit, le lot et la DLC/DDM. Conserve aussi l’étiquette physique jusqu’à la fin d’utilisation du produit.</p>'+
      textarea('notes','Observation')
    );
  }

  if(section === 'product_movements'){
    recordEl.innerHTML = '<article class="haccp-form-card"><h3>🔄 Réemballage, congélation et décongélation</h3><p>Chaque opération reste rattachée au lot fournisseur d’origine. N’indique une date limite interne que si elle est définie dans ton PMS.</p><div id="haccp-movement-form-loading">Chargement des lots réceptionnés…</div></article>';
    loadMovementItems().then(items => {
      if(currentRecordSection !== 'product_movements') return;
      const options = items.map(item => '<option value="'+esc(item.id)+'" data-expiry="'+esc(item.expiry_date || '')+'">'+esc(item.product_name)+' — lot '+esc(item.lot_number || 'non renseigné')+' — '+esc(item.supplier || '')+' ('+esc(item.receipt_number || '')+')</option>').join('');
      const target = $('#haccp-movement-form-loading');
      if(!target) return;
      target.outerHTML = items.length
        ? '<form class="haccp-form" id="haccp-movement-form"><label>Produit / lot d’origine<select name="receipt_item_id" required><option value="">Sélectionner un lot réceptionné</option>'+options+'</select></label><label>Opération<select name="movement_type" required><option value="repack">Réemballage / portionnement</option><option value="freeze">Mise au congélateur</option><option value="thaw">Décongélation</option><option value="use">Utilisation du produit</option><option value="discard">Élimination / perte</option></select></label>'+field('operation_date','Date de l’opération','date','required value="'+today()+'"')+field('quantity','Quantité concernée','number','required min="0.001" step="0.001"')+'<label>Unité<select name="quantity_unit"><option value="kg">kg</option><option value="g">g</option><option value="L">L</option><option value="ml">ml</option><option value="piece">pièce(s)</option></select></label>'+field('packaging_type','Type d’emballage après opération')+field('internal_label','Référence / étiquette interne')+field('original_expiry_date','DLC/DDM d’origine','date')+field('internal_use_by','Date limite interne validée par le PMS','date')+field('storage_location','Emplacement (ex. congélateur, tiroir 2)')+textarea('notes','Observations / lien avec le lot d’origine')+'<p class="opening-help">Ne jamais prolonger automatiquement une DLC. La congélation ne rend pas un produit sûr si la chaîne du froid ou les conditions de congélation n’étaient pas maîtrisées.</p><button type="submit" class="primary">Enregistrer l’opération</button></form>'
        : '<p>Aucun lot réceptionné disponible. Enregistre d’abord une réception de marchandises avec son numéro de lot.</p>';
      const select = $('#haccp-movement-form select[name="receipt_item_id"]');
      const expiry = $('#haccp-movement-form [name="original_expiry_date"]');
      select?.addEventListener('change', () => { const selected=select.selectedOptions[0]; if(expiry && !expiry.value) expiry.value=selected?.dataset.expiry || ''; });
    }).catch(error => status('Impossible de charger les lots : '+error.message,true));
  }

  if(section === 'oil'){
    recordEl.innerHTML = '<article class="haccp-form-card"><h3>🛢️ Contrôle visuel de l’huile</h3><form class="haccp-form">'+
      '<label>Action<select name="oil_action"><option value="controle">Contrôle visuel</option><option value="mise_en_service">Mise en service</option><option value="changement">Changement d’huile</option></select></label>'+
      '<label>Aspect de l’huile<select name="visual_result" required><option value="">Choisir</option><option value="ok">Conforme</option><option value="bad">Non conforme</option></select></label>'+
      '<div id="oil-corrective" class="hidden">'+textarea('corrective_action','Action corrective réalisée',true)+'</div>'+
      textarea('notes','Observation facultative')+
      '<button type="submit" class="primary">Enregistrer</button></form></article>';
  }

  if(section === 'nonconformities'){
    recordEl.innerHTML = formCard('⚠️ Gestion des non-conformités',
      '<label>Catégorie<select name="category"><option>Température</option><option>Réception</option><option>Chaîne du froid</option><option>Emballage</option><option>Panne matériel</option><option>Hygiène</option><option>Autre</option></select></label>'+
      textarea('description','Problème / description',true)+
      textarea('corrective_action','Action corrective',true)+
      textarea('result','Résultat')+
      '<label>Statut<select name="status"><option value="open">Ouverte</option><option value="monitoring">Surveillance</option><option value="resolved">Résolue</option></select></label>'
    );
  }

  panel?.querySelectorAll('[data-haccp-section]').forEach(button => {
    button.classList.toggle('active', button.dataset.haccpSection === section);
  });
}

function historyRows(rows, render){
  if(!rows?.length) return '<div class="availability-empty">Aucun enregistrement.</div>';
  return '<div class="haccp-history">'+rows.map(row => '<div class="haccp-history-row">'+render(row)+'</div>').join('')+'</div>';
}

async function loadConsult(section){
  currentConsultSection = section;
  if(!consultEl) return;
  consultEl.innerHTML = '<p>Chargement…</p>';
  panel?.querySelectorAll('[data-haccp-consult]').forEach(button => {
    button.classList.toggle('active', button.dataset.haccpConsult === section);
  });

  try{
    if(section === 'temperatures'){
      const {data,error} = await supabase.from('haccp_temperature_logs')
        .select('measured_temperature_c,measured_at,is_conforming,corrective_action,notes,haccp_equipment(name)')
        .order('measured_at',{ascending:false}).limit(100);
      if(error) throw error;
      consultEl.innerHTML = historyRows(data, row =>
        '<strong>'+esc(row.haccp_equipment?.name || 'Équipement')+'</strong> — '+temp(row.measured_temperature_c)+' — '+(row.is_conforming?'✓ Conforme':'⚠ Non conforme')+
        '<br><small>'+localDate(row.measured_at)+(row.corrective_action?' · Action : '+esc(row.corrective_action):'')+'</small>'
      );
    }

    if(section === 'transport'){
      const {data,error} = await supabase.from('haccp_transport_logs').select('*').order('departure_at',{ascending:false}).limit(100);
      if(error) throw error;
      consultEl.innerHTML = historyRows(data, row =>
        '<strong>'+esc(row.reference || row.transport_type)+'</strong> — '+(row.is_conforming?'✓ Conforme':'⚠ Non conforme')+
        '<br><small>'+localDate(row.departure_at)+' · Départ '+temp(row.departure_temperature_c)+' · Arrivée '+temp(row.arrival_temperature_c)+'</small>'
      );
    }

    if(section === 'cleaning'){
      const {data,error} = await supabase.from('haccp_cleaning_logs').select('*').order('cleaning_date',{ascending:false}).order('created_at',{ascending:false}).limit(250);
      if(error) throw error;
      const results={done:'✓ Conforme',nonconforming:'⚠ Non conforme',not_done:'✕ Non réalisé'};
      consultEl.innerHTML = historyRows(data, row =>
        '<strong>'+esc(row.zone)+'</strong> — '+esc(results[row.result]||'Enregistré')+
        '<br><small>'+esc(row.cleaning_date)+' · '+esc(row.service_period||'service non précisé')+' · '+esc(row.performed_by||'Responsable non renseigné')+'</small>'+
        '<br>Produit : '+esc(row.product_used||row.method_or_product||'Non renseigné')+
        (row.dilution?'<br>Dilution : '+esc(row.dilution):'')+
        (row.contact_time_minutes!==null && row.contact_time_minutes!==undefined?'<br>Temps de contact : '+esc(row.contact_time_minutes)+' min':'')+
        (row.verified_by?'<br>Vérifié par : '+esc(row.verified_by):'')+
        (row.corrective_action?'<br><strong>Action corrective / motif :</strong> '+esc(row.corrective_action):'')+
        (row.notes?'<br>Observation : '+esc(row.notes):'')
      );
    }

    if(section === 'receipts'){
      const {data,error} = await supabase.from('haccp_receipts')
        .select('*,haccp_receipt_items(*),haccp_receipt_photos(storage_path,original_name)')
        .order('received_at',{ascending:false}).limit(100);
      if(error) throw error;
      for(const receipt of data || []){
        for(const photo of receipt.haccp_receipt_photos || []){
          const {data:signed} = await supabase.storage.from('haccp-receipts').createSignedUrl(photo.storage_path,3600);
          photo.signed_url = signed?.signedUrl || '';
        }
      }
      consultEl.innerHTML = historyRows(data, row =>
        '<strong>'+esc(row.receipt_number)+'</strong> — '+esc(row.supplier)+' — '+(row.is_conforming?'✓ Conforme':'⚠ Non conforme')+
        '<br><small>'+localDate(row.received_at)+'</small>'+
        '<div>'+((row.haccp_receipt_items || []).map(item => '📦 '+esc(item.product_name)+(item.lot_number?' · lot '+esc(item.lot_number):'')).join('<br>'))+'</div>'+
        ((row.haccp_receipt_photos || []).map(photo => photo.signed_url
          ? '📷 <a target="_blank" rel="noopener" href="'+esc(photo.signed_url)+'">'+esc(photo.original_name || 'Voir la photo')+'</a>'
          : '📷 '+esc(photo.original_name || 'Photo enregistrée')).join('<br>'))
      );
    }

    if(section === 'lots'){
      const {data,error} = await supabase.from('haccp_lot_usage')
        .select('*,haccp_receipt_items(product_name,lot_number,haccp_receipts(receipt_number,supplier,received_at))')
        .order('used_from',{ascending:false}).limit(100);
      if(error) throw error;
      consultEl.innerHTML = historyRows(data, row => {
        const item = row.haccp_receipt_items || {};
        const receipt = item.haccp_receipts || {};
        return '<strong>'+esc(item.product_name || 'Produit')+'</strong> · lot '+esc(item.lot_number || 'non renseigné')+
          '<br><small>'+esc(receipt.receipt_number || '')+' · utilisé du '+esc(row.used_from)+(row.used_until?' au '+esc(row.used_until):' · en cours')+'</small>';
      });
    }

    if(section === 'product_movements'){
      const {data,error} = await supabase.from('haccp_product_movements')
        .select('*,haccp_receipt_items(product_name,lot_number,expiry_date,haccp_receipts(receipt_number,supplier))')
        .order('operation_at',{ascending:false}).limit(200);
      if(error) throw error;
      const labels={repack:'Réemballage / portionnement',freeze:'Mise au congélateur',thaw:'Décongélation',use:'Utilisation',discard:'Élimination / perte'};
      consultEl.innerHTML = historyRows(data, row => {
        const item=row.haccp_receipt_items||{}, receipt=item.haccp_receipts||{};
        return '<strong>'+esc(item.product_name||'Produit')+'</strong> — '+esc(labels[row.movement_type]||row.movement_type)+
          '<br><small>Lot fournisseur : '+esc(item.lot_number||'non renseigné')+' · '+esc(receipt.supplier||'')+' · Réception '+esc(receipt.receipt_number||'')+'</small>'+
          '<br>Quantité : '+esc(row.quantity)+' '+esc(row.quantity_unit)+' · Opération : '+esc(row.operation_at ? localDate(row.operation_at) : '')+
          (row.original_expiry_date?' · DLC/DDM d’origine : '+esc(row.original_expiry_date):'')+
          (row.internal_use_by?' · Date limite interne : '+esc(row.internal_use_by):'')+
          (row.storage_location?' · Emplacement : '+esc(row.storage_location):'')+
          (row.packaging_type?'<br>Emballage : '+esc(row.packaging_type):'')+
          (row.internal_label?'<br>Étiquette interne : '+esc(row.internal_label):'')+
          (row.notes?'<br>Notes : '+esc(row.notes):'');
      });
    }

    if(section === 'oil'){
      const {data,error} = await supabase.from('haccp_oil_logs').select('*').order('action_at',{ascending:false}).limit(100);
      if(error) throw error;
      consultEl.innerHTML = historyRows(data, row =>
        '<strong>'+esc(row.oil_action.replaceAll('_',' '))+'</strong> — '+(row.is_conforming?'✓ Conforme':'⚠ Non conforme')+
        '<br><small>'+localDate(row.action_at)+(row.result?' · '+esc(row.result):'')+'</small>'
      );
    }

    if(section === 'nonconformities'){
      const {data,error} = await supabase.from('haccp_nonconformities').select('*').order('occurred_at',{ascending:false}).limit(100);
      if(error) throw error;
      consultEl.innerHTML = historyRows(data, row =>
        '<strong>'+esc(row.category)+'</strong> — '+esc(row.status)+
        '<br>'+esc(row.description)+
        '<br><small>Action corrective : '+esc(row.corrective_action)+(row.result?' · Résultat : '+esc(row.result):'')+'</small>'
      );
    }
  }catch(error){
    consultEl.innerHTML = '<div class="availability-empty">Erreur : '+esc(error.message || error)+'</div>';
    status('Erreur de consultation : '+(error.message || error), true);
  }
}

function formValue(form,name){
  return String(form.elements[name]?.value || '').trim();
}

function numberValue(form,name){
  const raw = formValue(form,name).replace(',','.');
  return raw === '' ? null : Number(raw);
}

async function submitTemperature(form){
  const equipmentId = formValue(form,'equipment_id');
  const measured = numberValue(form,'temperature');
  const eq = equipment.find(item => item.id === equipmentId);
  if(!eq || !Number.isFinite(measured)) throw new Error('Température invalide.');
  const conforming = measured >= Number(eq.min_temperature_c) && measured <= Number(eq.max_temperature_c);
  const corrective = formValue(form,'corrective_action');
  if(!conforming && !corrective) throw new Error('Action corrective obligatoire pour une température non conforme.');

  const {error} = await supabase.from('haccp_temperature_logs').insert({
    equipment_id:equipmentId,
    measured_temperature_c:measured,
    corrective_action:corrective || null,
    notes:formValue(form,'notes') || null
  });
  if(error) throw error;
}

async function submitReceipt(form){
  const {data:number,error:numberError} = await supabase.rpc('haccp_next_receipt_number',{p_date:today()});
  if(numberError) throw numberError;

  const {data:receipt,error:receiptError} = await supabase.from('haccp_receipts').insert({
    receipt_number:number,
    supplier:formValue(form,'supplier'),
    packaging_conforming:form.elements.packaging_conforming.checked,
    is_conforming:form.elements.is_conforming.checked,
    temperature_c:numberValue(form,'temperature_c'),
    corrective_action:formValue(form,'corrective_action') || null,
    notes:formValue(form,'notes') || null
  }).select().single();
  if(receiptError) throw receiptError;

  const {data:item,error:itemError} = await supabase.from('haccp_receipt_items').insert({
    receipt_id:receipt.id,
    product_name:formValue(form,'product_name'),
    lot_number:formValue(form,'lot_number') || null,
    expiry_date:formValue(form,'expiry_date') || null,
    temperature_c:numberValue(form,'temperature_c')
  }).select().single();
  if(itemError) throw itemError;

  const photoFiles = [...(form.elements.photos?.files || [])];
  if(!photoFiles.length) throw new Error('La photo de l’étiquette est obligatoire.');
  for(const file of photoFiles){
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g,'_');
    const path = receipt.id+'/'+Date.now()+'-'+safeName;
    const {error:uploadError} = await supabase.storage.from('haccp-receipts').upload(path,file,{contentType:file.type});
    if(uploadError) throw uploadError;
    const {error:photoError} = await supabase.from('haccp_receipt_photos').insert({
      receipt_id:receipt.id,storage_path:path,original_name:file.name
    });
    if(photoError) throw photoError;
  }

  if(item.lot_number){
    const {error:usageError} = await supabase.from('haccp_lot_usage').insert({
      receipt_item_id:item.id,used_from:today()
    });
    if(usageError) throw usageError;
  }
}

async function loadMovementItems(){
  const {data,error}=await supabase.from('haccp_receipt_items')
    .select('id,product_name,lot_number,expiry_date,haccp_receipts(receipt_number,supplier)')
    .order('created_at',{ascending:false}).limit(300);
  if(error) throw error;
  return (data||[]).map(item=>({...item,receipt_number:item.haccp_receipts?.receipt_number||'',supplier:item.haccp_receipts?.supplier||''}));
}

async function submitProductMovement(form){
  const itemId=formValue(form,'receipt_item_id');
  const quantity=numberValue(form,'quantity');
  if(!itemId || !Number.isFinite(quantity) || quantity<=0) throw new Error('Sélectionne un lot et indique une quantité valide.');
  const movementType=formValue(form,'movement_type');
  const originalExpiry=formValue(form,'original_expiry_date')||null;
  const internalUseBy=formValue(form,'internal_use_by')||null;
  if(internalUseBy && !originalExpiry) throw new Error('Renseigne la DLC/DDM d’origine avant la date limite interne.');
  const {error}=await supabase.from('haccp_product_movements').insert({
    receipt_item_id:itemId,
    movement_type:movementType,
    operation_at:new Date(formValue(form,'operation_date')+'T12:00:00').toISOString(),
    quantity,
    quantity_unit:formValue(form,'quantity_unit'),
    packaging_type:formValue(form,'packaging_type')||null,
    internal_label:formValue(form,'internal_label')||null,
    original_expiry_date:originalExpiry,
    internal_use_by:internalUseBy,
    storage_location:formValue(form,'storage_location')||null,
    notes:formValue(form,'notes')||null
  });
  if(error) throw error;
}

async function submitGeneric(form){
  const section = currentRecordSection;
  if(section === 'temperatures') return submitTemperature(form);
  if(section === 'product_movements') return submitProductMovement(form);
  if(section === 'receipts') {
    const type=formValue(form,'product_temperature_type');
    if(type!=='ambient' && numberValue(form,'temperature_c')===null) throw new Error('La température est obligatoire pour un produit réfrigéré ou surgelé.');
    return submitReceipt(form);
  }

  let table = '';
  let payload = {};

  if(section === 'transport'){
    table = 'haccp_transport_logs';
    payload = {
      reference:formValue(form,'reference') || null,
      transport_type:formValue(form,'transport_type'),
      departure_temperature_c:numberValue(form,'departure_temperature_c'),
      arrival_temperature_c:numberValue(form,'arrival_temperature_c'),
      is_conforming:form.elements.is_conforming.checked,
      corrective_action:formValue(form,'corrective_action') || null,
      notes:formValue(form,'notes') || null
    };
  }

  if(section === 'cleaning'){
    table = 'haccp_cleaning_logs';
    payload = {
      cleaning_date:formValue(form,'cleaning_date'),
      zone:formValue(form,'zone'),
      frequency:formValue(form,'frequency'),
      method_or_product:formValue(form,'method_or_product') || null,
      performed_by:formValue(form,'performed_by') || null,
      notes:formValue(form,'notes') || null
    };
  }

  if(section === 'oil'){
    table = 'haccp_oil_logs';
    payload = {
      oil_action:formValue(form,'oil_action'),
      result:formValue(form,'result') || null,
      is_conforming:form.elements.is_conforming.checked,
      corrective_action:formValue(form,'corrective_action') || null,
      notes:formValue(form,'notes') || null
    };
  }

  if(section === 'nonconformities'){
    table = 'haccp_nonconformities';
    const state = formValue(form,'status');
    payload = {
      category:formValue(form,'category'),
      description:formValue(form,'description'),
      corrective_action:formValue(form,'corrective_action'),
      result:formValue(form,'result') || null,
      status:state,
      resolved_at:state === 'resolved' ? new Date().toISOString() : null
    };
  }

  if(!table) throw new Error('Section inconnue.');
  const {error} = await supabase.from(table).insert(payload);
  if(error) throw error;
}

async function loadCleaningTasks(){
  const {data,error}=await supabase.from('haccp_cleaning_logs').select('task_id,zone,cleaning_date,result,service_period').order('cleaning_date',{ascending:false});
  if(error) throw error;
  const last={};
  for(const row of data||[]){
    const id=row.task_id||row.zone;
    if(row.result==='done' && (!last[id] || row.cleaning_date>last[id])) last[id]=row.cleaning_date;
  }
  const now=new Date(today()+'T12:00:00');
  cleaningTasks=CLEANING_TASKS.map(task=>{
    const d=last[task.id];
    const age=d?Math.floor((now-new Date(d+'T12:00:00'))/86400000):null;
    const due=task.cycle==='each'||task.cycle==='service'||(task.cycle==='daily'?(!d||d<today()):(!d||age>=task.days));
    return {...task,last_done:d||null,due};
  }).filter(task=>task.due);
}

async function saveCleaningTasks(){
  const checked=[...recordEl.querySelectorAll('input[name="clean_task"]:checked')];
  if(!checked.length){status('Coche au moins une tâche réellement effectuée.',true);return;}
  const service=recordEl.querySelector('#cleaning-service')?.value||'end_day';
  const value=name=>String(recordEl.querySelector('[name="'+name+'"]')?.value||'').trim();
  const performedBy=value('performed_by');
  const product=value('product_used');
  const result=value('result')||'done';
  const corrective=value('corrective_action');
  if(!performedBy || !product){status('Renseigne la personne et le produit utilisé.',true);return;}
  if(result!=='done'&&!corrective){status('Renseigne le motif ou l’action corrective.',true);return;}
  const button=$('#haccp-cleaning-save'); if(button)button.disabled=true;
  try{
    const date=today();
    const rows=checked.map(input=>{
      const task=CLEANING_TASKS.find(t=>t.id===input.value);
      return {
        cleaning_date:date,task_id:task.id,zone:task.name,frequency:task.frequency,
        method_or_product:task.method,service_period:service,performed_by:performedBy,
        product_used:product,dilution:value('dilution')||null,
        contact_time_minutes:value('contact_time_minutes')===''?null:Number(value('contact_time_minutes')),
        result,corrective_action:corrective||null,verified_by:value('verified_by')||null,
        notes:value('notes')||null,validated:result==='done'
      };
    });
    const {error}=await supabase.from('haccp_cleaning_logs').insert(rows); if(error)throw error;
    status(checked.length+' opération(s) de nettoyage enregistrée(s).');
    await loadCleaningTasks(); cleaningTasksLoaded=true; renderRecord('cleaning');
  }catch(error){status('Erreur : '+error.message,true);}finally{if(button)button.disabled=false;}
}

async function loadEquipment(){
  status('Chargement HACCP…');
  const {data,error} = await supabase.from('haccp_equipment').select('*').eq('active',true).order('name');
  if(error){
    status('Erreur HACCP : '+error.message,true);
    return;
  }
  equipment = data || [];
  status('Module HACCP prêt.');
}

async function refreshHaccp(){
  await loadEquipment();
  if(currentMode === 'record') renderRecord(currentRecordSection);
  else loadConsult(currentConsultSection);
}

panel?.addEventListener('change', event => {
  if(event.target.name === 'visual_result') $('#oil-corrective')?.classList.toggle('hidden',event.target.value !== 'bad');
  if(event.target.id === 'cleaning-service'){
    const endDay=event.target.value==='end_day';
    recordEl?.querySelectorAll('[data-clean-cycle="daily"]').forEach(item=>item.classList.toggle('hidden',!endDay));
  }
});

panel?.addEventListener('click', async event => {
  const refresh = event.target.closest('#haccp-refresh');
  if(refresh){ event.preventDefault(); await refreshHaccp(); return; }
  if(event.target.closest('#haccp-cleaning-save')){ event.preventDefault(); await saveCleaningTasks(); return; }
  if(event.target.name==='visual_result'){ $('#oil-corrective')?.classList.toggle('hidden',event.target.value!=='bad'); }

  const modeButton = event.target.closest('[data-haccp-mode]');
  if(modeButton){ event.preventDefault(); setMode(modeButton.dataset.haccpMode); return; }

  const recordButton = event.target.closest('[data-haccp-section]');
  if(recordButton){ event.preventDefault(); renderRecord(recordButton.dataset.haccpSection); return; }

  const consultButton = event.target.closest('[data-haccp-consult]');
  if(consultButton){ event.preventDefault(); await loadConsult(consultButton.dataset.haccpConsult); }
});

recordEl?.addEventListener('submit', async event => {
  const form = event.target.closest('form.haccp-form');
  if(!form) return;
  event.preventDefault();

  if(!form.reportValidity()) return;

  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  try{
    await submitGeneric(form);
    status('Enregistrement effectué et horodaté.');
    form.reset();
    if(currentRecordSection === 'temperatures') renderRecord('temperatures');

  }catch(error){
    status('Erreur : '+(error.message || error),true);
  }finally{
    button.disabled = false;
  }
});

window.addEventListener('tammy:haccp-open', async () => {
  await refreshHaccp();
});

supabase.auth.onAuthStateChange(async () => {
  const {data:{session}} = await supabase.auth.getSession();
  $('#haccp-tab')?.classList.toggle('hidden',!session);
});

refreshHaccp();
