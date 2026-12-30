import { firebaseConfig, isFirebaseConfigured } from "./firebase-config.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore,
  collection,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  writeBatch
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// =========================================================================
// ESTADO GLOBAL Y CAPA DE DATOS (LOCAL STORAGE O FIREBASE FIRESTORE)
// =========================================================================
const USE_CLOUD = isFirebaseConfigured();
let auth = null;
let db = null;

if (USE_CLOUD) {
  const app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);
}

const STORAGE_KEY = "ecomaq_admin_finanzas_v1";
const SALDO_INICIAL_CAT = "Saldo Inicial / Apertura";
let pendingImportPayload = null;

const state = {
  movimientos: [],
  contratos: [],
  cajaChica: [],
  quoteItems: [
    {
      descripcion: "Limpieza total de propiedad con rotativa, desmalezadora y machetes",
      unidad: "Has",
      cantidad: 15,
      precioUnitario: 1600000
    }
  ]
};

let cashflowChart = null;
let expenseChart = null;

// Datos iniciales de ejemplo (solo para probar rápido en Modo Local)
function getSeedData() {
  const ym = getCurrentMonth();
  return {
    movimientos: [
      {
        id: "seed-1",
        fecha: `${ym}-05`,
        factura: "001-001-0000301",
        tipo: "ingreso",
        categoria: "Limpieza de Loteamiento",
        tercero: "NISA Inmobiliaria",
        obra: "Limpieza Zona Cordillera",
        concepto: "Limpieza mensual de calles (5 loteamientos)",
        medio: "Transferencia ueno bank",
        monto: 8000000
      },
      {
        id: "seed-2",
        fecha: `${ym}-10`,
        factura: "001-001-0000302",
        tipo: "ingreso",
        categoria: "Apertura / Obra Vial",
        tercero: "FOCARIS S.A.",
        obra: "Apertura Altos 14 Has",
        concepto: "Anticipo 40% apertura y conformación de calles",
        medio: "Transferencia ueno bank",
        monto: 78480000
      },
      {
        id: "seed-3",
        fecha: `${ym}-12`,
        factura: "001-004-0008120",
        tipo: "egreso",
        categoria: "Maquinaria y Repuestos",
        tercero: "Alquiler Maquinaria Vial",
        obra: "Apertura Altos 14 Has",
        concepto: "Horas de motoniveladora y retroexcavadora",
        medio: "Transferencia ueno bank",
        monto: 21000000
      },
      {
        id: "seed-4",
        fecha: `${ym}-15`,
        factura: "001-002-0014511",
        tipo: "egreso",
        categoria: "Combustible",
        tercero: "Estación de Servicio",
        obra: "Apertura Altos 14 Has",
        concepto: "Combustible retroexcavadora y camión tumba",
        medio: "Transferencia ueno bank",
        monto: 9800000
      }
    ],
    contratos: [
      {
        id: "cont-1",
        cliente: "FOCARIS S.A.",
        obra: "Apertura Altos 14 Has",
        montoTotal: 196200000,
        cuotas: [
          {
            nro: 0,
            concepto: "Anticipo 40%",
            monto: 78480000,
            fechaVenc: `${ym}-10`,
            fechaPago: `${ym}-10`,
            factura: "001-001-0000302",
            pagado: true
          },
          {
            nro: 1,
            concepto: "Cuota 1/2 (Finalización)",
            monto: 58860000,
            fechaVenc: `${ym}-28`,
            fechaPago: "",
            factura: "",
            pagado: false
          },
          {
            nro: 2,
            concepto: "Cuota 2/2 (30 días)",
            monto: 58860000,
            fechaVenc: addMonthsISO(`${ym}-28`, 1),
            fechaPago: "",
            factura: "",
            pagado: false
          }
        ]
      }
    ],
    cajaChica: [
      {
        id: "cj-1",
        fecha: `${ym}-14`,
        responsable: "Antonio",
        factura: "001-003-0139795",
        obra: "Limpieza Zona Cordillera",
        detalle: "Combustible móvil y desmalezadora",
        monto: 205000,
        reembolsado: false
      },
      {
        id: "cj-2",
        fecha: `${ym}-16`,
        responsable: "Antonio",
        factura: "001-001-0057923",
        obra: "Limpieza Zona Cordillera",
        detalle: "Aceite 2T, cuchillas y guantes",
        monto: 153000,
        reembolsado: false
      }
    ]
  };
}

// =========================================================================
// PERSISTENCIA (CLOUD vs LOCAL)
// =========================================================================
async function loadAllData() {
  if (!USE_CLOUD) {
    const raw = localStorage.getItem(STORAGE_KEY);
    const data = raw ? JSON.parse(raw) : getSeedData();
    state.movimientos = data.movimientos || [];
    state.contratos = data.contratos || [];
    state.cajaChica = data.cajaChica || [];
    if (!raw) saveLocal();
    return;
  }

  const [movSnap, contSnap, cajaSnap] = await Promise.all([
    getDocs(collection(db, "movimientos")),
    getDocs(collection(db, "contratos")),
    getDocs(collection(db, "cajaChica"))
  ]);

  state.movimientos = movSnap.docs.map(d => ({ id: d.id, ...d.data() }));
  state.contratos = contSnap.docs.map(d => ({ id: d.id, ...d.data() }));
  state.cajaChica = cajaSnap.docs.map(d => ({ id: d.id, ...d.data() }));
}

function saveLocal() {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      movimientos: state.movimientos,
      contratos: state.contratos,
      cajaChica: state.cajaChica
    })
  );
}

async function createItem(colName, item) {
  if (!USE_CLOUD) {
    const record = { ...item, id: `${colName}-${Date.now()}-${Math.random().toString(16).slice(2, 6)}` };
    state[colName].push(record);
    saveLocal();
    return record;
  }
  const ref = await addDoc(collection(db, colName), item);
  const record = { ...item, id: ref.id };
  state[colName].push(record);
  return record;
}

async function updateItem(colName, id, partial) {
  const idx = state[colName].findIndex(x => x.id === id);
  if (idx === -1) return;
  state[colName][idx] = { ...state[colName][idx], ...partial };
  if (!USE_CLOUD) {
    saveLocal();
    return;
  }
  await updateDoc(doc(db, colName, id), partial);
}

async function removeItem(colName, id) {
  state[colName] = state[colName].filter(x => x.id !== id);
  if (!USE_CLOUD) {
    saveLocal();
    return;
  }
  await deleteDoc(doc(db, colName, id));
}

// =========================================================================
// UTILIDADES DE FORMATO Y FECHAS
// =========================================================================
function formatGs(val) {
  const num = Math.round(Number(val) || 0);
  return `Gs. ${num.toLocaleString("es-PY")}`;
}

function getCurrentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function getTodayISO() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function addMonthsISO(isoDate, months) {
  const [y, m, d] = isoDate.split("-").map(Number);
  const date = new Date(y, m - 1 + months, d);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function escapeHtml(str = "") {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

// Conversor de números a letras en español (para Presupuestos en Guaraníes)
function numeroALetras(n) {
  n = Math.round(Number(n) || 0);
  if (n === 0) return "Cero";

  const unidades = ["", "un", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve"];
  const especiales = ["diez", "once", "doce", "trece", "catorce", "quince", "dieciséis", "diecisiete", "dieciocho", "diecinueve"];
  const decenas = ["", "", "veinte", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"];
  const centenas = ["", "ciento", "doscientos", "trescientos", "cuatrocientos", "quinientos", "seiscientos", "setecientos", "ochocientos", "novecientos"];

  function bloque(num) {
    if (num === 0) return "";
    if (num === 100) return "cien";
    let res = "";
    const c = Math.floor(num / 100);
    const r = num % 100;
    if (c > 0) res += centenas[c] + (r > 0 ? " " : "");
    if (r >= 10 && r <= 19) return res + especiales[r - 10];
    if (r >= 21 && r <= 29) return res + "veinti" + (r === 21 ? "ún" : unidades[r - 20]);
    const d = Math.floor(r / 10);
    const u = r % 10;
    if (d > 0) res += decenas[d] + (u > 0 ? " y " : "");
    if (u > 0) res += unidades[u];
    return res;
  }

  const millones = Math.floor(n / 1_000_000);
  const miles = Math.floor((n % 1_000_000) / 1000);
  const resto = n % 1000;

  let texto = [];
  if (millones === 1) texto.push("un millón");
  else if (millones > 1) texto.push(`${bloque(millones)} millones`);

  if (miles === 1) texto.push("mil");
  else if (miles > 1) texto.push(`${bloque(miles)} mil`);

  if (resto > 0) texto.push(resto === 1 ? "uno" : bloque(resto));

  const finalStr = texto.join(" ").trim();
  return finalStr.charAt(0).toUpperCase() + finalStr.slice(1);
}

// =========================================================================
// RENDERIZADO GENERAL
// =========================================================================
function renderAll() {
  renderDashboard();
  renderMovimientos();
  renderContratos();
  renderCajaChica();
  renderRentabilidad();
  renderQuotePreview();
}

function getSelectedMonth() {
  return document.getElementById("globalMonthFilter").value || getCurrentMonth();
}

function renderDashboard() {
  const ym = getSelectedMonth();
  let saldoTotal = 0;
  let ingresosMes = 0;
  let egresosMes = 0;

  state.movimientos.forEach(m => {
    const monto = Number(m.monto) || 0;
    saldoTotal += m.tipo === "ingreso" ? monto : -monto;
    if (m.categoria === SALDO_INICIAL_CAT) return;
    if ((m.fecha || "").startsWith(ym)) {
      if (m.tipo === "ingreso") ingresosMes += monto;
      else egresosMes += monto;
    }
  });

  // Cuotas pendientes y alertas
  const today = getTodayISO();
  let porCobrar = 0;
  const alerts = [];

  state.contratos.forEach(c => {
    (c.cuotas || []).forEach(q => {
      if (!q.pagado) {
        porCobrar += Number(q.monto) || 0;
        alerts.push({
          cliente: c.cliente,
          obra: c.obra,
          concepto: q.concepto,
          fechaVenc: q.fechaVenc,
          monto: q.monto,
          overdue: q.fechaVenc && q.fechaVenc < today
        });
      }
    });
  });

  alerts.sort((a, b) => (a.fechaVenc || "").localeCompare(b.fechaVenc || ""));

  document.getElementById("kpiSaldoTotal").textContent = formatGs(saldoTotal);
  document.getElementById("kpiIngresosMes").textContent = formatGs(ingresosMes);
  document.getElementById("kpiEgresosMes").textContent = formatGs(egresosMes);
  document.getElementById("kpiPorCobrar").textContent = formatGs(porCobrar);

  const alertsEl = document.getElementById("dashboardAlerts");
  if (alerts.length === 0) {
    alertsEl.innerHTML = `<p style="color:var(--text-light);font-size:0.9rem;">No hay cuotas pendientes de cobro.</p>`;
  } else {
    alertsEl.innerHTML = alerts.slice(0, 6).map(a => `
      <div class="alert-row ${a.overdue ? "overdue" : ""}">
        <div>
          <strong>${escapeHtml(a.cliente)} — ${escapeHtml(a.obra)}</strong>
          <div style="font-size:0.82rem;color:var(--text-light);">
            ${escapeHtml(a.concepto)} • Vence: <strong>${a.fechaVenc || "-"}</strong>
          </div>
        </div>
        <div style="text-align:right;">
          <strong>${formatGs(a.monto)}</strong>
          <div><span class="badge ${a.overdue ? "badge-overdue" : "badge-pending"}">${a.overdue ? "VENCIDA" : "PENDIENTE"}</span></div>
        </div>
      </div>
    `).join("");
  }

  // Resumen IVA 10% (Paraguay: IVA incluido = Monto / 11)
  const ivaDebito = Math.round(ingresosMes / 11);
  const ivaCredito = Math.round(egresosMes / 11);
  const ivaSaldo = ivaDebito - ivaCredito;

  document.getElementById("ivaSummary").innerHTML = `
    <div class="iva-line"><span>IVA Débito Fiscal (Ventas 10%)</span><strong>${formatGs(ivaDebito)}</strong></div>
    <div class="iva-line"><span>IVA Crédito Fiscal (Compras 10%)</span><strong>${formatGs(ivaCredito)}</strong></div>
    <div class="iva-line total">
      <span>${ivaSaldo >= 0 ? "IVA Estimado a Pagar" : "Saldo Técnico a Favor"}</span>
      <strong>${formatGs(Math.abs(ivaSaldo))}</strong>
    </div>
  `;

  renderCharts(ym);
}

function renderCharts(selectedYm) {
  // Últimos 6 meses
  const months = [];
  const [yr, mo] = selectedYm.split("-").map(Number);
  for (let i = 5; i >= 0; i--) {
    const d = new Date(yr, mo - 1 - i, 1);
    months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  }

  const ingSeries = months.map(m =>
    state.movimientos
      .filter(x => x.tipo === "ingreso" && x.categoria !== SALDO_INICIAL_CAT && (x.fecha || "").startsWith(m))
      .reduce((s, x) => s + Number(x.monto || 0), 0)
  );
  const egrSeries = months.map(m =>
    state.movimientos
      .filter(x => x.tipo === "egreso" && x.categoria !== SALDO_INICIAL_CAT && (x.fecha || "").startsWith(m))
      .reduce((s, x) => s + Number(x.monto || 0), 0)
  );

  if (cashflowChart) cashflowChart.destroy();
  cashflowChart = new Chart(document.getElementById("cashflowChart"), {
    type: "bar",
    data: {
      labels: months,
      datasets: [
        { label: "Ingresos (Gs.)", data: ingSeries, backgroundColor: "#2e5a27", borderRadius: 6 },
        { label: "Egresos (Gs.)", data: egrSeries, backgroundColor: "#7c3a10", borderRadius: 6 }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: "bottom" } }
    }
  });

  // Egresos del mes por categoría
  const catMap = {};
  state.movimientos
    .filter(x => x.tipo === "egreso" && x.categoria !== SALDO_INICIAL_CAT && (x.fecha || "").startsWith(selectedYm))
    .forEach(x => {
      catMap[x.categoria] = (catMap[x.categoria] || 0) + Number(x.monto || 0);
    });

  const catLabels = Object.keys(catMap);
  const catVals = Object.values(catMap);

  if (expenseChart) expenseChart.destroy();
  expenseChart = new Chart(document.getElementById("expenseChart"), {
    type: "doughnut",
    data: {
      labels: catLabels.length ? catLabels : ["Sin egresos en el mes"],
      datasets: [{
        data: catVals.length ? catVals : [1],
        backgroundColor: catVals.length
          ? ["#2e5a27", "#7c3a10", "#e09f3e", "#4e8045", "#a6521b", "#1e3d19", "#8c9c87"]
          : ["#e4ece2"]
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: "bottom" } }
    }
  });
}

function getFilteredMovimientos() {
  const showAll = document.getElementById("chkAllMonths")?.checked;
  const ym = showAll ? "" : getSelectedMonth();
  const tipo = document.getElementById("filterTipo").value;
  const cat = document.getElementById("filterCategoria").value;
  const q = document.getElementById("filterSearch").value.trim().toLowerCase();

  return state.movimientos
    .filter(m => {
      if (ym && !(m.fecha || "").startsWith(ym)) return false;
      if (tipo !== "todos" && m.tipo !== tipo) return false;
      if (cat !== "todas" && m.categoria !== cat) return false;
      if (q) {
        const hay = `${m.tercero} ${m.obra} ${m.concepto} ${m.factura}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => (b.fecha || "").localeCompare(a.fecha || ""));
}

function renderMovimientos() {
  const rows = getFilteredMovimientos();
  const tbody = document.getElementById("movimientosTableBody");

  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="10" style="text-align:center;color:var(--text-light);padding:24px;">No hay movimientos registrados para los filtros seleccionados.</td></tr>`;
    return;
  }

  tbody.innerHTML = rows.map(m => {
    const monto = Number(m.monto) || 0;
    const iva = m.categoria === SALDO_INICIAL_CAT ? 0 : Math.round(monto / 11);
    return `
      <tr>
        <td>${escapeHtml(m.fecha)}</td>
        <td>${escapeHtml(m.factura || "-")}</td>
        <td><strong>${escapeHtml(m.tercero)}</strong></td>
        <td>${escapeHtml(m.obra || "-")}</td>
        <td>${escapeHtml(m.concepto)}</td>
        <td>${escapeHtml(m.medio || "-")}</td>
        <td class="num text-green">${m.tipo === "ingreso" ? formatGs(monto) : "-"}</td>
        <td class="num text-red">${m.tipo === "egreso" ? formatGs(monto) : "-"}</td>
        <td class="num">${m.categoria === SALDO_INICIAL_CAT ? "-" : formatGs(iva)}</td>
        <td class="num">
          <button class="icon-btn text-red" data-del-mov="${m.id}" title="Eliminar">
            <i class="fa-solid fa-trash"></i>
          </button>
        </td>
      </tr>
    `;
  }).join("");
}

function renderContratos() {
  const container = document.getElementById("contratosContainer");
  const today = getTodayISO();

  if (!state.contratos.length) {
    container.innerHTML = `<p style="color:var(--text-light);">No hay contratos con cuotas cargados todavía.</p>`;
    return;
  }

  const sortedContratos = [...state.contratos].sort((a, b) => {
    const pendA = (a.cuotas || []).some(q => !q.pagado) ? 0 : 1;
    const pendB = (b.cuotas || []).some(q => !q.pagado) ? 0 : 1;
    if (pendA !== pendB) return pendA - pendB;
    return (b.montoTotal || 0) - (a.montoTotal || 0);
  });

  container.innerHTML = sortedContratos.map(c => {
    const cobrado = (c.cuotas || []).filter(q => q.pagado).reduce((s, q) => s + Number(q.monto || 0), 0);
    const pct = c.montoTotal > 0 ? Math.min(100, Math.round((cobrado / c.montoTotal) * 100)) : 0;

    return `
      <div class="contract-box">
        <div class="contract-head">
          <div>
            <h4>${escapeHtml(c.obra)} — <span style="color:var(--green-primary)">${escapeHtml(c.cliente)}</span></h4>
            <small style="color:var(--text-light);">
              Total: <strong>${formatGs(c.montoTotal)}</strong> | Cobrado: <strong>${formatGs(cobrado)}</strong> (${pct}%)
            </small>
          </div>
          <button class="icon-btn text-red" data-del-contrato="${c.id}" title="Eliminar contrato">
            <i class="fa-solid fa-trash"></i>
          </button>
        </div>
        <div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>
        <div class="table-responsive">
          <table class="data-table">
            <thead>
              <tr>
                <th>Concepto</th>
                <th>Vencimiento</th>
                <th>Factura Nº</th>
                <th>Fecha Pago</th>
                <th class="num">Monto</th>
                <th>Estado</th>
                <th class="num">Acción</th>
              </tr>
            </thead>
            <tbody>
              ${(c.cuotas || []).map((q, idx) => {
                const overdue = !q.pagado && q.fechaVenc && q.fechaVenc < today;
                const badgeClass = q.pagado ? "badge-paid" : overdue ? "badge-overdue" : "badge-pending";
                const badgeText = q.pagado ? "PAGADO" : overdue ? "VENCIDA" : "PENDIENTE";
                return `
                  <tr>
                    <td><strong>${escapeHtml(q.concepto)}</strong>${q.nota ? `<span class="cuota-note">${escapeHtml(q.nota)}</span>` : ""}</td>
                    <td>${escapeHtml(q.fechaVenc || "-")}</td>
                    <td>${escapeHtml(q.factura || "-")}</td>
                    <td>${escapeHtml(q.fechaPago || "-")}</td>
                    <td class="num"><strong>${formatGs(q.monto)}</strong></td>
                    <td><span class="badge ${badgeClass}">${badgeText}</span></td>
                    <td class="num">
                      ${q.pagado
                        ? `<span style="color:var(--success);font-size:0.82rem;"><i class="fa-solid fa-check"></i> En Caja</span>`
                        : `<button class="btn btn-primary btn-sm" data-pay-cuota="${c.id}|${idx}">Registrar Cobro</button>`
                      }
                    </td>
                  </tr>
                `;
              }).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }).join("");
}

function renderCajaChica() {
  const resp = document.getElementById("filterResponsableCaja").value;
  const rows = state.cajaChica
    .filter(x => resp === "todos" || x.responsable === resp)
    .sort((a, b) => (b.fecha || "").localeCompare(a.fecha || ""));

  const totalPendiente = rows.filter(x => !x.reembolsado).reduce((s, x) => s + Number(x.monto || 0), 0);
  const totalReembolsado = rows.filter(x => x.reembolsado).reduce((s, x) => s + Number(x.monto || 0), 0);

  document.getElementById("cajaChicaResumen").innerHTML = `
    <div class="mini-stat">Pendiente de reembolso: <strong class="text-red">${formatGs(totalPendiente)}</strong></div>
    <div class="mini-stat">Ya reembolsado: <strong class="text-green">${formatGs(totalReembolsado)}</strong></div>
  `;

  const tbody = document.getElementById("cajaChicaTableBody");
  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;color:var(--text-light);padding:20px;">Sin tickets registrados.</td></tr>`;
    return;
  }

  tbody.innerHTML = rows.map(item => `
    <tr>
      <td>${escapeHtml(item.fecha)}</td>
      <td><strong>${escapeHtml(item.responsable)}</strong></td>
      <td>${escapeHtml(item.factura || "-")}</td>
      <td>${escapeHtml(item.obra || "-")}</td>
      <td>${escapeHtml(item.detalle)}</td>
      <td class="num"><strong>${formatGs(item.monto)}</strong></td>
      <td><span class="badge ${item.reembolsado ? "badge-paid" : "badge-pending"}">${item.reembolsado ? "REEMBOLSADO" : "PENDIENTE"}</span></td>
      <td class="num">
        <button class="icon-btn text-red" data-del-caja="${item.id}" title="Eliminar">
          <i class="fa-solid fa-trash"></i>
        </button>
      </td>
    </tr>
  `).join("");
}

function renderRentabilidad() {
  const obras = {};
  const ensure = name => {
    const key = (name || "Sin obra asignada").trim();
    if (!obras[key]) obras[key] = { ingresos: 0, pendiente: 0, egresos: 0 };
    return obras[key];
  };

  state.movimientos.forEach(m => {
    if (m.categoria === SALDO_INICIAL_CAT) return;
    const o = ensure(m.obra);
    if (m.tipo === "ingreso") o.ingresos += Number(m.monto || 0);
    else o.egresos += Number(m.monto || 0);
  });

  state.contratos.forEach(c => {
    const o = ensure(c.obra);
    (c.cuotas || []).forEach(q => {
      if (!q.pagado) o.pendiente += Number(q.monto || 0);
    });
  });

  const entries = Object.entries(obras).sort((a, b) => b[1].ingresos - a[1].ingresos);
  const tbody = document.getElementById("rentabilidadTableBody");

  tbody.innerHTML = entries.map(([nombre, d]) => {
    const neto = d.ingresos - d.egresos;
    const margen = d.ingresos > 0 ? Math.round((neto / d.ingresos) * 100) : 0;
    return `
      <tr>
        <td><strong>${escapeHtml(nombre)}</strong></td>
        <td class="num text-green">${formatGs(d.ingresos)}</td>
        <td class="num">${formatGs(d.pendiente)}</td>
        <td class="num text-red">${formatGs(d.egresos)}</td>
        <td class="num ${neto >= 0 ? "text-green" : "text-red"}">${formatGs(neto)}</td>
        <td class="num"><strong>${margen}%</strong></td>
      </tr>
    `;
  }).join("");
}

// =========================================================================
// GENERADOR DE PRESUPUESTOS PDF
// =========================================================================
function renderQuoteInputs() {
  const box = document.getElementById("quoteItemsInputs");
  box.innerHTML = state.quoteItems.map((it, idx) => `
    <div class="quote-item-row">
      <input type="text" data-qidx="${idx}" data-qfield="descripcion" value="${escapeHtml(it.descripcion)}" placeholder="Descripción" />
      <input type="text" data-qidx="${idx}" data-qfield="unidad" value="${escapeHtml(it.unidad)}" placeholder="Has/m2" />
      <input type="number" step="0.1" data-qidx="${idx}" data-qfield="cantidad" value="${it.cantidad}" />
      <input type="number" data-qidx="${idx}" data-qfield="precioUnitario" value="${it.precioUnitario}" />
      <button type="button" class="icon-btn text-red" data-qdel="${idx}">&times;</button>
    </div>
  `).join("");
  renderQuotePreview();
}

function renderQuotePreview() {
  document.getElementById("prevNumero").textContent = document.getElementById("qNumero").value || "00037";
  document.getElementById("prevFecha").textContent = document.getElementById("qFecha").value || getTodayISO();
  document.getElementById("prevCliente").textContent = document.getElementById("qCliente").value || "-";
  document.getElementById("prevRuc").textContent = document.getElementById("qRuc").value || "-";
  document.getElementById("prevReferencia").textContent = document.getElementById("qReferencia").value || "-";
  document.getElementById("prevFormaPago").textContent = document.getElementById("qFormaPago").value || "";

  let total = 0;
  document.getElementById("prevItemsBody").innerHTML = state.quoteItems.map((it, idx) => {
    const sub = Math.round((Number(it.cantidad) || 0) * (Number(it.precioUnitario) || 0));
    total += sub;
    return `
      <tr>
        <td>${idx + 1}</td>
        <td>${escapeHtml(it.descripcion)}</td>
        <td>${it.cantidad} ${escapeHtml(it.unidad)}</td>
        <td class="num">${(Number(it.precioUnitario) || 0).toLocaleString("es-PY")}</td>
        <td class="num">${sub.toLocaleString("es-PY")}</td>
      </tr>
    `;
  }).join("");

  document.getElementById("prevTotal").textContent = total.toLocaleString("es-PY");
  document.getElementById("prevLetras").textContent = `${numeroALetras(total)}.-`;
}

// =========================================================================
// EXPORTACIÓN CSV Y RESPALDO JSON
// =========================================================================
function exportMovimientosCsv() {
  const rows = getFilteredMovimientos();
  const headers = ["Fecha", "Factura", "Tipo", "Categoria", "Tercero", "Obra", "Concepto", "Medio", "Credito", "Debito", "IVA_10"];
  const lines = [headers.join(";")];

  rows.forEach(m => {
    const monto = Number(m.monto) || 0;
    const iva = Math.round(monto / 11);
    const cols = [
      m.fecha,
      m.factura || "",
      m.tipo,
      m.categoria,
      m.tercero,
      m.obra || "",
      m.concepto,
      m.medio || "",
      m.tipo === "ingreso" ? monto : 0,
      m.tipo === "egreso" ? monto : 0,
      iva
    ].map(v => `"${String(v).replaceAll('"', '""')}"`);
    lines.push(cols.join(";"));
  });

  const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `ECOMAQ_Movimientos_${getSelectedMonth()}.csv`;
  link.click();
}

function downloadJsonBackup() {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `ECOMAQ_Respaldo_${getTodayISO()}.json`;
  link.click();
}

// =========================================================================
// EVENTOS E INICIALIZACIÓN
// =========================================================================

// =========================================================================
// IMPORTACIÓN JSON Y CALIBRACIÓN DE SALDO REAL
// =========================================================================
function getMovKey(m) {
  return `${m.fecha || ""}|${m.tipo || ""}|${Number(m.monto) || 0}|${(m.factura || "").trim()}|${(m.tercero || "").trim().toLowerCase()}|${(m.concepto || "").trim().toLowerCase()}`;
}

function getContratoKey(c) {
  return `${(c.cliente || "").trim().toLowerCase()}|${(c.obra || "").trim().toLowerCase()}|${Number(c.montoTotal) || 0}`;
}

function getCajaKey(x) {
  return `${x.fecha || ""}|${(x.responsable || "").trim().toLowerCase()}|${Number(x.monto) || 0}|${(x.factura || "").trim()}`;
}

async function setSaldoRealActual(targetSaldo) {
  // Calcula saldo actual excluyendo ajustes previos de saldo inicial
  const baseSaldo = state.movimientos
    .filter(m => m.categoria !== SALDO_INICIAL_CAT)
    .reduce((s, m) => s + (m.tipo === "ingreso" ? Number(m.monto || 0) : -Number(m.monto || 0)), 0);

  // Elimina ajustes anteriores de Saldo Inicial / Apertura para evitar acumular ajustes
  const oldAdjusts = state.movimientos.filter(m => m.categoria === SALDO_INICIAL_CAT);
  for (const adj of oldAdjusts) {
    await removeItem("movimientos", adj.id);
  }

  const delta = Math.round(targetSaldo - baseSaldo);
  if (delta === 0) return;

  await createItem("movimientos", {
    tipo: delta > 0 ? "ingreso" : "egreso",
    fecha: getTodayISO(),
    factura: "AJUSTE-APERTURA",
    medio: "Transferencia ueno bank",
    tercero: "Saldo Inicial Real",
    categoria: SALDO_INICIAL_CAT,
    obra: "Ajuste Bancario / Apertura",
    monto: Math.abs(delta),
    concepto: `Calibración de saldo real al ${getTodayISO()} (Objetivo: ${formatGs(targetSaldo)})`
  });
}

function setImportStatus(msg, cls = "") {
  const el = document.getElementById("importStatus");
  el.textContent = msg;
  el.className = "import-status" + (cls ? ` ${cls}` : "");
  el.classList.remove("hidden");
}

async function commitDeleteInBatches(colName, items, onProgress) {
  if (!USE_CLOUD) {
    state[colName] = [];
    saveLocal();
    return;
  }
  const CHUNK = 400;
  for (let i = 0; i < items.length; i += CHUNK) {
    const slice = items.slice(i, i + CHUNK);
    const batch = writeBatch(db);
    for (const item of slice) {
      batch.delete(doc(db, colName, item.id));
    }
    await batch.commit();
    const deletedIds = new Set(slice.map(x => x.id));
    state[colName] = state[colName].filter(x => !deletedIds.has(x.id));
    if (onProgress) onProgress(Math.min(i + slice.length, items.length), items.length);
  }
}

async function commitInsertInBatches(colName, records, onProgress) {
  if (!records.length) return;
  if (!USE_CLOUD) {
    for (const clean of records) {
      state[colName].push({
        ...clean,
        id: `${colName}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`
      });
    }
    saveLocal();
    if (onProgress) onProgress(records.length, records.length);
    return;
  }
  const CHUNK = 400;
  for (let i = 0; i < records.length; i += CHUNK) {
    const slice = records.slice(i, i + CHUNK);
    const batch = writeBatch(db);
    const added = [];
    for (const clean of slice) {
      const ref = doc(collection(db, colName));
      batch.set(ref, clean);
      added.push({ ...clean, id: ref.id });
    }
    await batch.commit();
    state[colName].push(...added);
    if (onProgress) onProgress(Math.min(i + slice.length, records.length), records.length);
  }
}

async function runJsonImport(payload, mode, saldoRealStr) {
  const movs = Array.isArray(payload.movimientos) ? payload.movimientos : [];
  const conts = Array.isArray(payload.contratos) ? payload.contratos : [];
  const cajas = Array.isArray(payload.cajaChica) ? payload.cajaChica : [];

  const btn = document.getElementById("btnConfirmImport");
  btn.disabled = true;

  try {
    if (mode === "replace") {
      if (state.movimientos.length) {
        setImportStatus(`Limpiando movimientos anteriores (0/${state.movimientos.length})...`);
        await commitDeleteInBatches("movimientos", [...state.movimientos], (d, t) =>
          setImportStatus(`Limpiando movimientos anteriores (${d}/${t})...`)
        );
      }
      if (state.contratos.length) {
        setImportStatus("Limpiando contratos anteriores...");
        await commitDeleteInBatches("contratos", [...state.contratos]);
      }
      if (state.cajaChica.length) {
        setImportStatus("Limpiando caja chica anterior...");
        await commitDeleteInBatches("cajaChica", [...state.cajaChica]);
      }
    }

    const existingMovKeys = new Set(state.movimientos.map(getMovKey));
    const existingContKeys = new Set(state.contratos.map(getContratoKey));
    const existingCajaKeys = new Set(state.cajaChica.map(getCajaKey));

    const toInsertMov = [];
    const toInsertCont = [];
    const toInsertCaja = [];
    let skipped = 0;

    for (const raw of movs) {
      const clean = { ...raw };
      delete clean.id;
      const key = getMovKey(clean);
      if (mode === "merge" && existingMovKeys.has(key)) {
        skipped++;
      } else {
        toInsertMov.push(clean);
        existingMovKeys.add(key);
      }
    }

    for (const raw of conts) {
      const clean = { ...raw };
      delete clean.id;
      const key = getContratoKey(clean);
      if (mode === "merge" && existingContKeys.has(key)) {
        skipped++;
      } else {
        toInsertCont.push(clean);
        existingContKeys.add(key);
      }
    }

    for (const raw of cajas) {
      const clean = { ...raw };
      delete clean.id;
      const key = getCajaKey(clean);
      if (mode === "merge" && existingCajaKeys.has(key)) {
        skipped++;
      } else {
        toInsertCaja.push(clean);
        existingCajaKeys.add(key);
      }
    }

    const totalNew = toInsertMov.length + toInsertCont.length + toInsertCaja.length;
    let doneTotal = 0;

    await commitInsertInBatches("movimientos", toInsertMov, (d) => {
      setImportStatus(`Subiendo movimientos por lotes rápidos (${doneTotal + d}/${totalNew})...`);
    });
    doneTotal += toInsertMov.length;

    await commitInsertInBatches("contratos", toInsertCont, (d) => {
      setImportStatus(`Subiendo contratos (${doneTotal + d}/${totalNew})...`);
    });
    doneTotal += toInsertCont.length;

    await commitInsertInBatches("cajaChica", toInsertCaja, (d) => {
      setImportStatus(`Subiendo caja chica (${doneTotal + d}/${totalNew})...`);
    });
    doneTotal += toInsertCaja.length;

    if (saldoRealStr !== "") {
      const targetSaldo = Number(saldoRealStr);
      if (!Number.isNaN(targetSaldo)) {
        setImportStatus("Calibrando Saldo Inicial Real...");
        await setSaldoRealActual(targetSaldo);
      }
    }

    renderAll();
    setImportStatus(
      `Listo: +${toInsertMov.length} movimientos, +${toInsertCont.length} contratos, +${toInsertCaja.length} tickets de caja chica` +
      (skipped > 0 ? ` (${skipped} omitidos por duplicado).` : "."),
      "ok"
    );
    document.getElementById("importFileInput").value = "";
    pendingImportPayload = null;
  } catch (err) {
    console.error("Error en importación:", err);
    setImportStatus(`Error al importar: ${err.message || err}. Revisá las reglas de Firestore o tu conexión.`, "err");
    btn.disabled = false;
  }
}

function bindEvents() {
  // Navegación lateral
  const titles = {
    dashboard: "Dashboard Financiero",
    movimientos: "Ingresos y Egresos",
    cuotas: "Facturación y Cuotas",
    cajaChica: "Caja Chica",
    rentabilidad: "Rentabilidad por Obra",
    presupuestos: "Presupuestos PDF"
  };

  document.querySelectorAll(".nav-item").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".nav-item").forEach(b => b.classList.remove("active"));
      document.querySelectorAll(".view").forEach(v => v.classList.remove("active"));
      btn.classList.add("active");
      const view = btn.dataset.view;
      document.getElementById(`view-${view}`).classList.add("active");
      document.getElementById("viewTitle").textContent = titles[view];
      document.getElementById("sidebar").classList.remove("open");
    });
  });

  document.getElementById("mobileMenuBtn").addEventListener("click", () => {
    document.getElementById("sidebar").classList.toggle("open");
  });

  // Filtros
  document.getElementById("globalMonthFilter").addEventListener("change", renderAll);
  document.getElementById("filterTipo").addEventListener("change", renderMovimientos);
  document.getElementById("filterCategoria").addEventListener("change", renderMovimientos);
  document.getElementById("filterSearch").addEventListener("input", renderMovimientos);
  document.getElementById("filterResponsableCaja").addEventListener("change", renderCajaChica);

  // Abrir / cerrar modales
  const openModal = id => document.getElementById(id).classList.remove("hidden");
  const closeModal = id => document.getElementById(id).classList.add("hidden");

  document.getElementById("btnQuickAdd").addEventListener("click", () => {
    document.getElementById("mFecha").value = getTodayISO();
    openModal("modalMovimiento");
  });
  document.getElementById("btnNewContrato").addEventListener("click", () => {
    document.getElementById("cFechaInicio").value = getTodayISO();
    openModal("modalContrato");
  });
  document.getElementById("btnNewCajaItem").addEventListener("click", () => {
    document.getElementById("cjFecha").value = getTodayISO();
    openModal("modalCaja");
  });
  document.querySelectorAll(".close-modal").forEach(b => {
    b.addEventListener("click", () => closeModal(b.dataset.close));
  });

  // Guardar movimiento
  document.getElementById("formMovimiento").addEventListener("submit", async e => {
    e.preventDefault();
    await createItem("movimientos", {
      tipo: document.getElementById("mTipo").value,
      fecha: document.getElementById("mFecha").value,
      factura: document.getElementById("mFactura").value.trim(),
      medio: document.getElementById("mMedio").value,
      tercero: document.getElementById("mTercero").value.trim(),
      categoria: document.getElementById("mCategoria").value,
      obra: document.getElementById("mObra").value.trim(),
      monto: Number(document.getElementById("mMonto").value),
      concepto: document.getElementById("mConcepto").value.trim()
    });
    e.target.reset();
    closeModal("modalMovimiento");
    renderAll();
  });

  // Guardar contrato con cuotas automáticas
  document.getElementById("formContrato").addEventListener("submit", async e => {
    e.preventDefault();
    const cliente = document.getElementById("cCliente").value.trim();
    const obra = document.getElementById("cObra").value.trim();
    const montoTotal = Number(document.getElementById("cMontoTotal").value);
    const anticipoPct = Number(document.getElementById("cAnticipoPct").value);
    const cantCuotas = Number(document.getElementById("cCuotas").value);
    const fechaInicio = document.getElementById("cFechaInicio").value;

    const cuotas = [];
    const montoAnticipo = Math.round((montoTotal * anticipoPct) / 100);
    if (montoAnticipo > 0) {
      cuotas.push({
        nro: 0,
        concepto: `Anticipo ${anticipoPct}%`,
        monto: montoAnticipo,
        fechaVenc: fechaInicio,
        fechaPago: "",
        factura: "",
        pagado: false
      });
    }
    const saldo = montoTotal - montoAnticipo;
    const montoCuota = Math.round(saldo / cantCuotas);
    for (let i = 1; i <= cantCuotas; i++) {
      cuotas.push({
        nro: i,
        concepto: `Cuota ${i}/${cantCuotas}`,
        monto: i === cantCuotas ? saldo - montoCuota * (cantCuotas - 1) : montoCuota,
        fechaVenc: addMonthsISO(fechaInicio, i),
        fechaPago: "",
        factura: "",
        pagado: false
      });
    }

    await createItem("contratos", { cliente, obra, montoTotal, cuotas });
    e.target.reset();
    closeModal("modalContrato");
    renderAll();
  });

  // Guardar ticket caja chica
  document.getElementById("formCaja").addEventListener("submit", async e => {
    e.preventDefault();
    await createItem("cajaChica", {
      fecha: document.getElementById("cjFecha").value,
      responsable: document.getElementById("cjResponsable").value,
      factura: document.getElementById("cjFactura").value.trim(),
      obra: document.getElementById("cjObra").value.trim(),
      detalle: document.getElementById("cjDetalle").value.trim(),
      monto: Number(document.getElementById("cjMonto").value),
      reembolsado: false
    });
    e.target.reset();
    closeModal("modalCaja");
    renderAll();
  });

  // Reembolsar bloque de caja chica -> genera automáticamente 1 egreso en el libro principal
  document.getElementById("btnReembolsarCaja").addEventListener("click", async () => {
    const resp = document.getElementById("filterResponsableCaja").value;
    const pendientes = state.cajaChica.filter(x => !x.reembolsado && (resp === "todos" || x.responsable === resp));
    if (!pendientes.length) {
      alert("No hay tickets pendientes para reembolsar.");
      return;
    }
    const total = pendientes.reduce((s, x) => s + Number(x.monto || 0), 0);
    const labelResp = resp === "todos" ? "Varios" : resp;
    if (!confirm(`¿Cerrar y reembolsar ${pendientes.length} tickets por ${formatGs(total)} (${labelResp})? Esto registrará el egreso automáticamente.`)) {
      return;
    }

    for (const item of pendientes) {
      await updateItem("cajaChica", item.id, { reembolsado: true });
    }
    await createItem("movimientos", {
      tipo: "egreso",
      fecha: getTodayISO(),
      factura: "REEMBOLSO",
      medio: "Transferencia ueno bank",
      tercero: `Caja Chica ${labelResp}`,
      categoria: "Reembolso Caja Chica",
      obra: pendientes[0].obra || "Operaciones de Campo",
      monto: total,
      concepto: `Reembolso de ${pendientes.length} tickets de caja chica`
    });
    renderAll();
  });

  // Delegación de acciones en tablas (eliminar y cobrar cuota)
  document.body.addEventListener("click", async e => {
    const delMov = e.target.closest("[data-del-mov]");
    if (delMov && confirm("¿Eliminar este movimiento?")) {
      await removeItem("movimientos", delMov.dataset.delMov);
      renderAll();
      return;
    }

    const delCaja = e.target.closest("[data-del-caja]");
    if (delCaja && confirm("¿Eliminar este ticket de caja chica?")) {
      await removeItem("cajaChica", delCaja.dataset.delCaja);
      renderAll();
      return;
    }

    const delCont = e.target.closest("[data-del-contrato]");
    if (delCont && confirm("¿Eliminar este contrato y su plan de cuotas?")) {
      await removeItem("contratos", delCont.dataset.delContrato);
      renderAll();
      return;
    }

    const payBtn = e.target.closest("[data-pay-cuota]");
    if (payBtn) {
      const [contratoId, idxStr] = payBtn.dataset.payCuota.split("|");
      const idx = Number(idxStr);
      const contrato = state.contratos.find(c => c.id === contratoId);
      if (!contrato) return;
      const cuota = contrato.cuotas[idx];
      const factura = prompt(`Ingresá el Nro. de Factura para "${cuota.concepto}" (${formatGs(cuota.monto)}):`, cuota.factura || "001-001-0000");
      if (factura === null) return;

      const updatedCuotas = contrato.cuotas.map((q, i) =>
        i === idx ? { ...q, pagado: true, factura: factura.trim(), fechaPago: getTodayISO() } : q
      );

      await updateItem("contratos", contratoId, { cuotas: updatedCuotas });
      await createItem("movimientos", {
        tipo: "ingreso",
        fecha: getTodayISO(),
        factura: factura.trim(),
        medio: "Transferencia ueno bank",
        tercero: contrato.cliente,
        categoria: "Apertura / Obra Vial",
        obra: contrato.obra,
        monto: cuota.monto,
        concepto: `Cobro ${cuota.concepto} - ${contrato.obra}`
      });
      renderAll();
    }
  });

  // Presupuestos PDF
  ["qNumero", "qFecha", "qCliente", "qRuc", "qReferencia", "qFormaPago"].forEach(id => {
    document.getElementById(id).addEventListener("input", renderQuotePreview);
  });

  document.getElementById("btnAddQuoteRow").addEventListener("click", () => {
    state.quoteItems.push({ descripcion: "", unidad: "Has", cantidad: 1, precioUnitario: 0 });
    renderQuoteInputs();
  });

  document.getElementById("quoteItemsInputs").addEventListener("input", e => {
    const idx = e.target.dataset.qidx;
    const field = e.target.dataset.qfield;
    if (idx === undefined) return;
    state.quoteItems[idx][field] = e.target.type === "number" ? Number(e.target.value) : e.target.value;
    renderQuotePreview();
  });

  document.getElementById("quoteItemsInputs").addEventListener("click", e => {
    const del = e.target.closest("[data-qdel]");
    if (!del) return;
    state.quoteItems.splice(Number(del.dataset.qdel), 1);
    renderQuoteInputs();
  });

  document.getElementById("btnPrintQuote").addEventListener("click", () => window.print());
  document.getElementById("chkAllMonths").addEventListener("change", renderMovimientos);
  document.getElementById("btnExportCsv").addEventListener("click", exportMovimientosCsv);
  document.getElementById("btnBackupJson").addEventListener("click", downloadJsonBackup);

  // Calibrar saldo real desde KPI Dashboard
  document.getElementById("btnAjustarSaldo").addEventListener("click", async () => {
    const saldoActual = state.movimientos.reduce(
      (s, m) => s + (m.tipo === "ingreso" ? Number(m.monto || 0) : -Number(m.monto || 0)),
      0
    );
    const val = prompt(
      `Ingresá el saldo REAL actual en banco/caja (Gs.) según tu extracto ueno bank o Excel.

Saldo actual en el sistema: ${formatGs(saldoActual)}
(Esto ajusta el Saldo Inicial sin afectar ventas ni IVA 10%):`,
      String(Math.round(saldoActual))
    );
    if (val === null || val.trim() === "") return;
    const num = Number(val.replaceAll(".", "").replaceAll(",", "").trim());
    if (Number.isNaN(num)) {
      alert("Número inválido.");
      return;
    }
    try {
      await setSaldoRealActual(num);
      renderAll();
    } catch (err) {
      alert("Error al ajustar saldo: " + (err.message || err));
    }
  });

  // Abrir modal de importación JSON
  document.getElementById("btnImportJson").addEventListener("click", () => {
    pendingImportPayload = null;
    document.getElementById("formImport").reset();
    document.getElementById("importPreviewBox").classList.add("hidden");
    document.getElementById("importStatus").classList.add("hidden");
    document.getElementById("btnConfirmImport").disabled = true;
    openModal("modalImport");
  });

  document.getElementById("importFileInput").addEventListener("change", async e => {
    const file = e.target.files?.[0];
    const preview = document.getElementById("importPreviewBox");
    const btn = document.getElementById("btnConfirmImport");
    document.getElementById("importStatus").classList.add("hidden");
    if (!file) {
      pendingImportPayload = null;
      preview.classList.add("hidden");
      btn.disabled = true;
      return;
    }
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const mCount = Array.isArray(parsed.movimientos) ? parsed.movimientos.length : 0;
      const cCount = Array.isArray(parsed.contratos) ? parsed.contratos.length : 0;
      const jCount = Array.isArray(parsed.cajaChica) ? parsed.cajaChica.length : 0;
      if (mCount + cCount + jCount === 0) {
        throw new Error("El archivo no contiene movimientos, contratos ni cajaChica.");
      }
      pendingImportPayload = parsed;
      const notaHtml = parsed.meta?.nota ? `<p style="font-size:0.8rem;color:#3d5439;"><em>${escapeHtml(parsed.meta.nota)}</em></p>` : "";
      preview.innerHTML = `<p><strong>Archivo listo:</strong> ${mCount} movimientos • ${cCount} contratos • ${jCount} tickets de caja chica</p>${notaHtml}`;
      preview.classList.remove("hidden");
      btn.disabled = false;
    } catch (err) {
      pendingImportPayload = null;
      preview.innerHTML = `<p style="color:var(--danger);"><strong>Archivo inválido:</strong> ${escapeHtml(err.message)}</p>`;
      preview.classList.remove("hidden");
      btn.disabled = true;
    }
  });

  document.getElementById("formImport").addEventListener("submit", async e => {
    e.preventDefault();
    if (!pendingImportPayload) return;
    const mode = document.querySelector('input[name="importMode"]:checked').value;
    if (mode === "replace" && !confirm("¿Seguro que querés BORRAR todos los datos actuales en Firebase/navegador y reemplazarlos por el archivo?")) {
      return;
    }
    const saldoStr = document.getElementById("importSaldoReal").value.trim();
    await runJsonImport(pendingImportPayload, mode, saldoStr);
  });

  // Login / Logout Firebase
  if (USE_CLOUD) {
    document.getElementById("loginForm").addEventListener("submit", async e => {
      e.preventDefault();
      const errEl = document.getElementById("loginError");
      errEl.classList.add("hidden");
      try {
        await signInWithEmailAndPassword(
          auth,
          document.getElementById("loginEmail").value.trim(),
          document.getElementById("loginPassword").value
        );
      } catch (err) {
        errEl.textContent = "Credenciales incorrectas o usuario no habilitado.";
        errEl.classList.remove("hidden");
      }
    });

    document.getElementById("btnLogout").addEventListener("click", () => signOut(auth));
  }
}

async function init() {
  document.getElementById("globalMonthFilter").value = getCurrentMonth();
  document.getElementById("qFecha").value = getTodayISO();
  bindEvents();
  renderQuoteInputs();

  const badge = document.getElementById("syncBadge");
  if (!USE_CLOUD) {
    badge.className = "sync-badge local";
    badge.innerHTML = `<i class="fa-solid fa-hard-drive"></i> <span>Modo Local (Demo)</span>`;
    await loadAllData();
    renderAll();
    return;
  }

  badge.className = "sync-badge cloud";
  badge.innerHTML = `<i class="fa-solid fa-cloud"></i> <span>Firebase Nube</span>`;
  document.getElementById("btnLogout").classList.remove("hidden");

  onAuthStateChanged(auth, async user => {
    const loginEl = document.getElementById("loginScreen");
    const appEl = document.getElementById("appShell");
    if (user) {
      loginEl.classList.add("hidden");
      appEl.classList.remove("hidden");
      await loadAllData();
      renderAll();
    } else {
      appEl.classList.add("hidden");
      loginEl.classList.remove("hidden");
    }
  });
}

init();
