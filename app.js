(() => {
  const STORAGE_KEY = "flujo_caja_personal_v1";

  const MONTHS_FULL = [
    "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
    "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"
  ];
  const MONTHS_SHORT = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

  const DEFAULT_CATEGORIES = {
    Ingreso: ["Salario", "Freelance / Extra", "Inversiones", "Ventas", "Otros Ingresos"],
    Gasto: [
      "Vivienda / Alquiler",
      "Alimentación",
      "Servicios básicos",
      "Transporte",
      "Salud",
      "Ocio y salidas",
      "Suscripciones",
      "Educación",
      "Deudas / Tarjetas",
      "Otros Gastos"
    ]
  };

  function createSampleTransactions(year) {
    const y = String(year);
    const items = [
      [`${y}-01-02`, "Ingreso", "Salario", "Sueldo mensual enero", 2500],
      [`${y}-01-05`, "Gasto", "Vivienda / Alquiler", "Alquiler departamento", 850],
      [`${y}-01-10`, "Gasto", "Alimentación", "Compra supermercado", 320],
      [`${y}-01-15`, "Gasto", "Servicios básicos", "Luz, agua e internet", 120],
      [`${y}-01-20`, "Gasto", "Transporte", "Bencina / transporte público", 95],
      [`${y}-02-02`, "Ingreso", "Salario", "Sueldo mensual febrero", 2500],
      [`${y}-02-05`, "Gasto", "Vivienda / Alquiler", "Alquiler departamento", 850],
      [`${y}-02-12`, "Ingreso", "Freelance / Extra", "Proyecto diseño web", 450],
      [`${y}-02-14`, "Gasto", "Ocio y salidas", "Cena y cine", 110],
      [`${y}-02-18`, "Gasto", "Suscripciones", "Streaming y música", 35],
      [`${y}-03-02`, "Ingreso", "Salario", "Sueldo mensual marzo", 2500],
      [`${y}-03-05`, "Gasto", "Vivienda / Alquiler", "Alquiler departamento", 850],
      [`${y}-03-11`, "Gasto", "Alimentación", "Supermercado quincenal", 280],
      [`${y}-03-19`, "Gasto", "Salud", "Consulta médica y farmacia", 90]
    ];
    return items.map(([date, type, category, description, amount], idx) => ({
      id: `demo_${idx + 1}_${Date.now()}`,
      date,
      type,
      category,
      description,
      amount
    }));
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.transactions) && parsed.categories) {
          return parsed;
        }
      }
    } catch (_) {}
    const currentYear = new Date().getFullYear();
    return {
      isSample: true,
      settings: { currencyCode: "$", symbol: "$", decimals: 2 },
      categories: {
        Ingreso: [...DEFAULT_CATEGORIES.Ingreso],
        Gasto: [...DEFAULT_CATEGORIES.Gasto]
      },
      transactions: createSampleTransactions(currentYear)
    };
  }

  let state = loadState();
  let selectedYear = new Date().getFullYear();
  let activeView = "resumen";
  let breakdownType = "Gasto";
  let selectedChartMonth = null;
  let modalType = "Gasto";
  let deferredInstallPrompt = null;
  let toastTimer = null;

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  // Helpers
  function fmtMoney(value) {
    const dec = Number(state.settings.decimals ?? 2);
    const sym = state.settings.symbol || "$";
    const absVal = Math.abs(Number(value) || 0);
    const formatted = absVal.toLocaleString("es-ES", {
      minimumFractionDigits: dec,
      maximumFractionDigits: dec
    });
    return (value < 0 ? "-" : "") + sym + formatted;
  }

  function fmtDate(iso) {
    if (!iso) return "";
    const [y, m, d] = iso.split("-");
    return `${d}/${m}/${y}`;
  }

  function todayISO() {
    const now = new Date();
    const tzOffset = now.getTimezoneOffset() * 60000;
    return new Date(now - tzOffset).toISOString().slice(0, 10);
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add("hidden"), 2500);
  }

  function getYearTransactions(year) {
    const yStr = String(year);
    return state.transactions.filter((tx) => tx.date && tx.date.startsWith(yStr));
  }

  // DOM Elements
  const yearSelect = document.getElementById("yearSelect");
  const sampleBanner = document.getElementById("sampleBanner");
  const txModal = document.getElementById("txModal");
  const txForm = document.getElementById("txForm");
  const txIdInput = document.getElementById("txId");
  const txAmountInput = document.getElementById("txAmount");
  const txDateInput = document.getElementById("txDate");
  const txCategorySelect = document.getElementById("txCategory");
  const txDescInput = document.getElementById("txDesc");
  const deleteTxBtn = document.getElementById("deleteTxBtn");
  const txModalTitle = document.getElementById("txModalTitle");

  // Populate static month filter
  function initMonthFilter() {
    const sel = document.getElementById("filterMonth");
    MONTHS_FULL.forEach((m, i) => {
      const opt = document.createElement("option");
      opt.value = String(i + 1);
      opt.textContent = m;
      sel.appendChild(opt);
    });
  }

  function syncYearOptions() {
    const years = new Set([new Date().getFullYear(), selectedYear]);
    state.transactions.forEach((tx) => {
      if (tx.date && tx.date.length >= 4) {
        const y = parseInt(tx.date.slice(0, 4), 10);
        if (!isNaN(y)) years.add(y);
      }
    });
    const sorted = Array.from(years).sort((a, b) => b - a);
    yearSelect.innerHTML = sorted
      .map((y) => `<option value="${y}" ${y === selectedYear ? "selected" : ""}>${y}</option>`)
      .join("");
  }

  function renderResumen() {
    const txs = getYearTransactions(selectedYear);
    let totalIng = 0;
    let totalGas = 0;
    let ingCount = 0;
    let gasCount = 0;

    const monthly = Array.from({ length: 12 }, (_, idx) => ({
      month: idx + 1,
      name: MONTHS_FULL[idx],
      short: MONTHS_SHORT[idx],
      ing: 0,
      gas: 0
    }));

    txs.forEach((tx) => {
      const mIdx = parseInt(tx.date.slice(5, 7), 10) - 1;
      const amt = Number(tx.amount) || 0;
      if (tx.type === "Ingreso") {
        totalIng += amt;
        ingCount++;
        if (mIdx >= 0 && mIdx < 12) monthly[mIdx].ing += amt;
      } else {
        totalGas += amt;
        gasCount++;
        if (mIdx >= 0 && mIdx < 12) monthly[mIdx].gas += amt;
      }
    });

    const net = totalIng - totalGas;
    const rate = totalIng > 0 ? (net / totalIng) * 100 : 0;

    document.getElementById("kpiIngresos").textContent = fmtMoney(totalIng);
    document.getElementById("kpiIngresosSub").textContent = `${ingCount} ${ingCount === 1 ? "registro" : "registros"}`;
    document.getElementById("kpiGastos").textContent = fmtMoney(totalGas);
    document.getElementById("kpiGastosSub").textContent = `${gasCount} ${gasCount === 1 ? "registro" : "registros"}`;
    document.getElementById("kpiNeto").textContent = fmtMoney(net);
    document.getElementById("kpiEstado").textContent =
      totalIng === 0 && totalGas === 0 ? "Sin movimientos" : net >= 0 ? "Superávit anual" : "Déficit anual";
    document.getElementById("kpiAhorro").textContent = `${rate.toFixed(1)}%`;
    document.getElementById("tableYearBadge").textContent = String(selectedYear);

    // Chart
    const maxVal = Math.max(1, ...monthly.map((m) => Math.max(m.ing, m.gas)));
    const chartEl = document.getElementById("monthlyChart");
    chartEl.innerHTML = monthly
      .map((m) => {
        const ingPct = Math.round((m.ing / maxVal) * 100);
        const gasPct = Math.round((m.gas / maxVal) * 100);
        const isSel = selectedChartMonth === m.month;
        return `
          <div class="chart-col ${isSel ? "selected" : ""}" data-chart-month="${m.month}" title="${m.name}: Ing ${fmtMoney(m.ing)} / Gas ${fmtMoney(m.gas)}">
            <div class="chart-bars">
              <div class="bar bar-income" style="height:${m.ing > 0 ? Math.max(4, ingPct) : 2}%"></div>
              <div class="bar bar-expense" style="height:${m.gas > 0 ? Math.max(4, gasPct) : 2}%"></div>
            </div>
            <span class="chart-label">${m.short}</span>
          </div>
        `;
      })
      .join("");

    const detailEl = document.getElementById("chartDetail");
    if (selectedChartMonth) {
      const m = monthly[selectedChartMonth - 1];
      const mNet = m.ing - m.gas;
      detailEl.textContent = `${m.name}: Ing. ${fmtMoney(m.ing)} · Gas. ${fmtMoney(m.gas)} · Neto ${fmtMoney(mNet)}`;
    } else {
      detailEl.textContent = "Toca un mes para ver el detalle";
    }

    // Category Breakdown
    const catTotals = new Map();
    const listForType = state.categories[breakdownType] || [];
    listForType.forEach((c) => catTotals.set(c, 0));

    let typeTotal = 0;
    txs.forEach((tx) => {
      if (tx.type === breakdownType) {
        const amt = Number(tx.amount) || 0;
        typeTotal += amt;
        catTotals.set(tx.category, (catTotals.get(tx.category) || 0) + amt);
      }
    });

    const sortedCats = Array.from(catTotals.entries())
      .filter(([, amt]) => amt > 0)
      .sort((a, b) => b[1] - a[1]);

    const breakdownEl = document.getElementById("categoryBreakdown");
    if (sortedCats.length === 0) {
      breakdownEl.innerHTML = `<div class="empty-state">No hay ${breakdownType.toLowerCase()}s registrados en ${selectedYear}.</div>`;
    } else {
      const barCls = breakdownType === "Gasto" ? "expense" : "income";
      breakdownEl.innerHTML = sortedCats
        .map(([cat, amt]) => {
          const pct = typeTotal > 0 ? (amt / typeTotal) * 100 : 0;
          return `
            <div class="breakdown-item">
              <div class="breakdown-top">
                <span class="breakdown-name">${escapeHtml(cat)}</span>
                <span class="breakdown-meta">${fmtMoney(amt)}<span class="breakdown-pct">${pct.toFixed(1)}%</span></span>
              </div>
              <div class="progress-track">
                <div class="progress-fill ${barCls}" style="width:${Math.max(2, pct)}%"></div>
              </div>
            </div>
          `;
        })
        .join("");
    }

    // Monthly Table
    let accum = 0;
    const tbody = document.getElementById("monthlyTableBody");
    const rowsHtml = monthly
      .map((m) => {
        const mNet = m.ing - m.gas;
        accum += mNet;
        const hasActivity = m.ing > 0 || m.gas > 0;
        const statusHtml = !hasActivity
          ? `<span class="pill pill-neutral">-</span>`
          : mNet >= 0
          ? `<span class="pill pill-pos">Superávit</span>`
          : `<span class="pill pill-neg">Déficit</span>`;
        const netCls = mNet > 0 ? "text-pos" : mNet < 0 ? "text-neg" : "";
        return `
          <tr>
            <td><strong>${m.short}</strong></td>
            <td class="num">${fmtMoney(m.ing)}</td>
            <td class="num">${fmtMoney(m.gas)}</td>
            <td class="num ${netCls}">${fmtMoney(mNet)}</td>
            <td class="num">${fmtMoney(accum)}</td>
            <td class="center">${statusHtml}</td>
          </tr>
        `;
      })
      .join("");

    const totalStatus =
      totalIng === 0 && totalGas === 0
        ? `<span class="pill pill-neutral">-</span>`
        : net >= 0
        ? `<span class="pill pill-pos">Superávit</span>`
        : `<span class="pill pill-neg">Déficit</span>`;

    tbody.innerHTML =
      rowsHtml +
      `
      <tr class="total-row">
        <td>TOTAL</td>
        <td class="num">${fmtMoney(totalIng)}</td>
        <td class="num">${fmtMoney(totalGas)}</td>
        <td class="num">${fmtMoney(net)}</td>
        <td class="num">${fmtMoney(accum)}</td>
        <td class="center">${totalStatus}</td>
      </tr>
    `;
  }

  function syncCategoryFilter() {
    const sel = document.getElementById("filterCategory");
    const current = sel.value;
    const allCats = Array.from(
      new Set([...state.categories.Gasto, ...state.categories.Ingreso, ...state.transactions.map((t) => t.category)])
    ).filter(Boolean);
    sel.innerHTML =
      `<option value="all">Todas las categorías</option>` +
      allCats.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");
    if (allCats.includes(current)) sel.value = current;
  }

  function renderMovimientos() {
    syncCategoryFilter();
    const q = document.getElementById("searchInput").value.trim().toLowerCase();
    const fMonth = document.getElementById("filterMonth").value;
    const fType = document.getElementById("filterType").value;
    const fCat = document.getElementById("filterCategory").value;

    const filtered = getYearTransactions(selectedYear)
      .filter((tx) => {
        if (fMonth !== "all") {
          const m = parseInt(tx.date.slice(5, 7), 10);
          if (String(m) !== fMonth) return false;
        }
        if (fType !== "all" && tx.type !== fType) return false;
        if (fCat !== "all" && tx.category !== fCat) return false;
        if (q) {
          const hay = `${tx.category} ${tx.description} ${tx.type}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));

    let fIng = 0;
    let fGas = 0;
    filtered.forEach((tx) => {
      if (tx.type === "Ingreso") fIng += Number(tx.amount) || 0;
      else fGas += Number(tx.amount) || 0;
    });

    document.getElementById("filterSummary").innerHTML = `
      <span>${filtered.length} ${filtered.length === 1 ? "movimiento" : "movimientos"}</span>
      <span>Ing: <strong class="text-pos">${fmtMoney(fIng)}</strong> · Gas: <strong class="text-neg">${fmtMoney(fGas)}</strong></span>
    `;

    const listEl = document.getElementById("txList");
    if (filtered.length === 0) {
      listEl.innerHTML = `
        <div class="card empty-state">
          No hay movimientos para mostrar.<br/>Toca el botón <strong>+</strong> para registrar uno.
        </div>
      `;
      return;
    }

    listEl.innerHTML = filtered
      .map((tx) => {
        const sign = tx.type === "Ingreso" ? "+" : "-";
        const arrow = tx.type === "Ingreso" ? "↑" : "↓";
        return `
          <article class="tx-item" data-edit-tx="${escapeHtml(tx.id)}">
            <div class="tx-left">
              <div class="tx-badge ${tx.type}">${arrow}</div>
              <div class="tx-info">
                <div class="tx-cat">${escapeHtml(tx.category)}</div>
                <div class="tx-desc">${escapeHtml(tx.description || tx.type)}</div>
              </div>
            </div>
            <div class="tx-right">
              <div class="tx-amount ${tx.type}">${sign}${fmtMoney(tx.amount)}</div>
              <div class="tx-date">${fmtDate(tx.date)}</div>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function renderCategorias() {
    ["Gasto", "Ingreso"].forEach((type) => {
      const list = state.categories[type] || [];
      const countEl = document.getElementById(type === "Gasto" ? "gastoCatCount" : "ingresoCatCount");
      const ulEl = document.getElementById(type === "Gasto" ? "gastoCatList" : "ingresoCatList");
      countEl.textContent = String(list.length);
      ulEl.innerHTML = list
        .map(
          (cat, idx) => `
          <li class="cat-row">
            <span class="cat-name">${escapeHtml(cat)}</span>
            <div class="cat-actions">
              <button type="button" class="chip-btn" data-rename-cat="${type}" data-idx="${idx}">Renombrar</button>
              <button type="button" class="chip-btn danger" data-del-cat="${type}" data-idx="${idx}">Quitar</button>
            </div>
          </li>
        `
        )
        .join("");
    });
  }

  function renderAjustes() {
    const curVal = `${state.settings.currencyCode}|${state.settings.symbol}`;
    const curSel = document.getElementById("currencySelect");
    if ([...curSel.options].some((o) => o.value === curVal)) {
      curSel.value = curVal;
    }
    document.getElementById("decimalsSelect").value = String(state.settings.decimals ?? 2);
  }

  function renderAll() {
    syncYearOptions();
    sampleBanner.classList.toggle("hidden", !state.isSample);
    document.getElementById("amountSymbol").textContent = state.settings.symbol || "$";

    if (activeView === "resumen") renderResumen();
    if (activeView === "movimientos") renderMovimientos();
    if (activeView === "categorias") renderCategorias();
    if (activeView === "ajustes") renderAjustes();
  }

  // Modal Functions
  function populateModalCategories(type, selectedCat = null) {
    const cats = state.categories[type] || [];
    const options = [...cats];
    if (selectedCat && !options.includes(selectedCat)) options.push(selectedCat);
    txCategorySelect.innerHTML = options
      .map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`)
      .join("");
    if (selectedCat) txCategorySelect.value = selectedCat;
  }

  function setModalType(type, keepCat = null) {
    modalType = type;
    document.querySelectorAll(".type-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.type === type);
    });
    populateModalCategories(type, keepCat);
  }

  function openModal(tx = null) {
    if (tx) {
      txModalTitle.textContent = "Editar Movimiento";
      txIdInput.value = tx.id;
      setModalType(tx.type, tx.category);
      txAmountInput.value = tx.amount;
      txDateInput.value = tx.date;
      txDescInput.value = tx.description || "";
      deleteTxBtn.classList.remove("hidden");
    } else {
      txModalTitle.textContent = "Nuevo Movimiento";
      txIdInput.value = "";
      setModalType("Gasto");
      txAmountInput.value = "";
      txDateInput.value = todayISO();
      txDescInput.value = "";
      deleteTxBtn.classList.add("hidden");
    }
    txModal.classList.remove("hidden");
    setTimeout(() => txAmountInput.focus(), 60);
  }

  function closeModal() {
    txModal.classList.add("hidden");
  }

  // Export CSV (UTF-8 BOM for Excel)
  function exportCSV() {
    const headers = ["Fecha", "Tipo", "Categoría", "Descripción", "Monto", "Mes", "Año"];
    const rows = [...state.transactions]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((tx) => {
        const month = parseInt(tx.date.slice(5, 7), 10) || "";
        const year = parseInt(tx.date.slice(0, 4), 10) || "";
        return [
          fmtDate(tx.date),
          tx.type,
          tx.category,
          tx.description || "",
          Number(tx.amount).toFixed(2),
          month,
          year
        ]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(",");
      });

    const csv = "\uFEFF" + [headers.join(","), ...rows].join("\r\n");
    downloadBlob(csv, `flujo_de_caja_${selectedYear}.csv`, "text/csv;charset=utf-8;");
    showToast("Archivo CSV listo para abrir en Excel");
  }

  function exportJSON() {
    const payload = JSON.stringify(state, null, 2);
    downloadBlob(payload, `respaldo_flujo_caja_${todayISO()}.json`, "application/json");
    showToast("Respaldo JSON descargado");
  }

  function downloadBlob(content, filename, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 500);
  }

  // Event Wiring
  function bindEvents() {
    // Bottom Navigation
    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeView = btn.dataset.nav;
        document.querySelectorAll(".nav-item").forEach((b) => b.classList.toggle("active", b === btn));
        document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.dataset.view === activeView));
        const titles = {
          resumen: "Resumen personal",
          movimientos: "Historial de movimientos",
          categorias: "Categorías personalizables",
          ajustes: "Preferencias y respaldo"
        };
        document.getElementById("topbarSubtitle").textContent = titles[activeView];
        renderAll();
      });
    });

    // Year change
    yearSelect.addEventListener("change", () => {
      selectedYear = parseInt(yearSelect.value, 10);
      selectedChartMonth = null;
      renderAll();
    });

    // Clear sample data
    document.getElementById("clearSampleBtn").addEventListener("click", () => {
      state.transactions = [];
      state.isSample = false;
      saveState();
      renderAll();
      showToast("Listo para registrar tus propios datos");
    });

    // Chart tap
    document.getElementById("monthlyChart").addEventListener("click", (e) => {
      const col = e.target.closest("[data-chart-month]");
      if (!col) return;
      const m = parseInt(col.dataset.chartMonth, 10);
      selectedChartMonth = selectedChartMonth === m ? null : m;
      renderResumen();
    });

    // Breakdown toggle
    document.querySelectorAll("[data-cat-type]").forEach((btn) => {
      btn.addEventListener("click", () => {
        breakdownType = btn.dataset.catType;
        document.querySelectorAll("[data-cat-type]").forEach((b) => b.classList.toggle("active", b === btn));
        renderResumen();
      });
    });

    // Filters
    ["searchInput", "filterMonth", "filterType", "filterCategory"].forEach((id) => {
      document.getElementById(id).addEventListener("input", renderMovimientos);
      document.getElementById(id).addEventListener("change", renderMovimientos);
    });

    // Edit transaction
    document.getElementById("txList").addEventListener("click", (e) => {
      const item = e.target.closest("[data-edit-tx]");
      if (!item) return;
      const tx = state.transactions.find((t) => t.id === item.dataset.editTx);
      if (tx) openModal(tx);
    });

    // FAB & Modal
    document.getElementById("fabAdd").addEventListener("click", () => openModal());
    document.getElementById("closeModalBtn").addEventListener("click", closeModal);
    txModal.addEventListener("click", (e) => {
      if (e.target === txModal) closeModal();
    });

    document.querySelectorAll(".type-btn").forEach((btn) => {
      btn.addEventListener("click", () => setModalType(btn.dataset.type));
    });

    txForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const amount = parseFloat(txAmountInput.value);
      if (isNaN(amount) || amount <= 0) {
        showToast("Ingresa un monto válido mayor a 0");
        return;
      }
      const dateVal = txDateInput.value || todayISO();
      const catVal = txCategorySelect.value;
      const descVal = txDescInput.value.trim();
      const existingId = txIdInput.value;

      if (existingId) {
        const idx = state.transactions.findIndex((t) => t.id === existingId);
        if (idx !== -1) {
          state.transactions[idx] = {
            id: existingId,
            date: dateVal,
            type: modalType,
            category: catVal,
            description: descVal,
            amount
          };
        }
        showToast("Movimiento actualizado");
      } else {
        state.transactions.push({
          id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          date: dateVal,
          type: modalType,
          category: catVal,
          description: descVal,
          amount
        });
        state.isSample = false;
        showToast(`${modalType} registrado`);
      }

      const txYear = parseInt(dateVal.slice(0, 4), 10);
      if (!isNaN(txYear)) selectedYear = txYear;

      saveState();
      closeModal();
      renderAll();
    });

    deleteTxBtn.addEventListener("click", () => {
      const id = txIdInput.value;
      if (!id) return;
      state.transactions = state.transactions.filter((t) => t.id !== id);
      saveState();
      closeModal();
      renderAll();
      showToast("Movimiento eliminado");
    });

    // Category forms
    document.querySelectorAll("[data-add-cat]").forEach((form) => {
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const type = form.dataset.addCat;
        const input = form.querySelector("input");
        const name = input.value.trim();
        if (!name) return;
        if (state.categories[type].some((c) => c.toLowerCase() === name.toLowerCase())) {
          showToast("Esa categoría ya existe");
          return;
        }
        state.categories[type].push(name);
        input.value = "";
        saveState();
        renderCategorias();
        showToast(`Categoría "${name}" agregada`);
      });
    });

    document.querySelector('[data-view="categorias"]').addEventListener("click", (e) => {
      const renameBtn = e.target.closest("[data-rename-cat]");
      if (renameBtn) {
        const type = renameBtn.dataset.renameCat;
        const idx = Number(renameBtn.dataset.idx);
        const oldName = state.categories[type][idx];
        const newName = prompt("Nuevo nombre para la categoría:", oldName);
        if (!newName || !newName.trim() || newName.trim() === oldName) return;
        const clean = newName.trim();
        state.categories[type][idx] = clean;
        state.transactions.forEach((tx) => {
          if (tx.type === type && tx.category === oldName) tx.category = clean;
        });
        saveState();
        renderAll();
        showToast("Categoría renombrada");
        return;
      }

      const delBtn = e.target.closest("[data-del-cat]");
      if (delBtn) {
        const type = delBtn.dataset.delCat;
        const idx = Number(delBtn.dataset.idx);
        if (state.categories[type].length <= 1) {
          showToast("Debes conservar al menos una categoría");
          return;
        }
        const name = state.categories[type][idx];
        state.categories[type].splice(idx, 1);
        saveState();
        renderCategorias();
        showToast(`Categoría "${name}" quitada`);
      }
    });

    // Settings
    document.getElementById("currencySelect").addEventListener("change", (e) => {
      const [currencyCode, symbol] = e.target.value.split("|");
      state.settings.currencyCode = currencyCode;
      state.settings.symbol = symbol;
      if (["CLP", "COP", "ARS"].includes(currencyCode)) {
        state.settings.decimals = 0;
        document.getElementById("decimalsSelect").value = "0";
      }
      saveState();
      renderAll();
      showToast("Moneda actualizada");
    });

    document.getElementById("decimalsSelect").addEventListener("change", (e) => {
      state.settings.decimals = parseInt(e.target.value, 10);
      saveState();
      renderAll();
    });

    document.getElementById("exportCsvBtn").addEventListener("click", exportCSV);
    document.getElementById("exportJsonBtn").addEventListener("click", exportJSON);

    document.getElementById("importJsonInput").addEventListener("change", (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const imported = JSON.parse(reader.result);
          if (!Array.isArray(imported.transactions) || !imported.categories) {
            throw new Error("Formato inválido");
          }
          state = imported;
          saveState();
          renderAll();
          showToast("Respaldo restaurado correctamente");
        } catch (_) {
          showToast("El archivo no es un respaldo válido");
        }
      };
      reader.readAsText(file);
      e.target.value = "";
    });

    document.getElementById("loadDemoBtn").addEventListener("click", () => {
      state.transactions = createSampleTransactions(selectedYear);
      state.isSample = true;
      saveState();
      renderAll();
      showToast("Datos de ejemplo cargados");
    });

    document.getElementById("wipeDataBtn").addEventListener("click", () => {
      if (!confirm("¿Seguro que quieres borrar todos los movimientos registrados?")) return;
      state.transactions = [];
      state.isSample = false;
      saveState();
      renderAll();
      showToast("Movimientos eliminados");
    });

    // PWA Install Prompt
    const installBtns = [document.getElementById("installBtn"), document.getElementById("installBtnSettings")];
    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      installBtns.forEach((b) => b.classList.remove("hidden"));
    });

    installBtns.forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!deferredInstallPrompt) return;
        deferredInstallPrompt.prompt();
        const { outcome } = await deferredInstallPrompt.userChoice;
        if (outcome === "accepted") {
          installBtns.forEach((b) => b.classList.add("hidden"));
          showToast("¡App instalada!");
        }
        deferredInstallPrompt = null;
      });
    });

    window.addEventListener("appinstalled", () => {
      installBtns.forEach((b) => b.classList.add("hidden"));
      deferredInstallPrompt = null;
    });
  }

  // Register Service Worker
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }

  // Init
  initMonthFilter();
  bindEvents();
  renderAll();
})();
