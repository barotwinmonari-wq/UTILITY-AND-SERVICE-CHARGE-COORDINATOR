import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  ExecutiveChartsBundle,
  ExecutiveReportData,
} from './executiveReportData';
import { getActiveMetersCatalog } from './meterRegistry';

function fmtNum(val: number, decimals: number = 1): string {
  return new Intl.NumberFormat('en-KE', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(val);
}

function fmtKsh(val: number): string {
  return `KSh ${new Intl.NumberFormat('en-KE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(val)}`;
}

function getLastAutoTableY(doc: jsPDF, fallbackY: number): number {
  const anyDoc = doc as unknown as { lastAutoTable?: { finalY?: number } };
  return anyDoc.lastAutoTable?.finalY ?? fallbackY;
}

function safeAscii(str: string | undefined): string {
  if (!str) return '';
  return str
    .replace(/m³/g, 'm3')
    .replace(/³/g, '3')
    .replace(/—/g, '-')
    .replace(/–/g, '-')
    .replace(/·/g, '|')
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=');
}

function drawSectionHeading(
  doc: jsPDF,
  title: string,
  subtitle: string,
  x: number,
  y: number,
  contentWidth: number
): number {
  doc.setFillColor(15, 23, 42);
  doc.rect(x, y, 3, 9, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42);
  doc.text(safeAscii(title), x + 6, y + 4.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(safeAscii(subtitle), x + 6, y + 9);

  doc.setDrawColor(226, 232, 240);
  doc.line(x, y + 11.5, x + contentWidth, y + 11.5);

  return y + 16;
}

function getImageAspectRatio(dataUrl: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      resolve({ w: img.naturalWidth || 920, h: img.naturalHeight || 400 });
    };
    img.onerror = () => {
      resolve({ w: 920, h: 400 });
    };
    img.src = dataUrl;
  });
}

export async function generateAndDownloadExecutivePdf(
  report: ExecutiveReportData,
  charts: ExecutiveChartsBundle
): Promise<void> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 210mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 297mm
  const marginX = 14;
  const topMargin = 20;
  const bottomMargin = 18;
  const contentWidth = pageWidth - marginX * 2; // 182mm

  const ensureSpace = (currentY: number, neededHeight: number): number => {
    if (currentY + neededHeight > pageHeight - bottomMargin) {
      doc.addPage();
      return topMargin;
    }
    return currentY;
  };

  // =========================================================================
  // PAGE 1: BRANDED EXECUTIVE HEADER, KPI OVERVIEW, FLIERS & NOTES
  // =========================================================================
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 38, 'F');
  doc.setFillColor(5, 150, 105);
  doc.rect(0, 38, pageWidth, 2.2, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(255, 255, 255);
  doc.text('GATHONI PARK FARM', marginX, 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  doc.text('Executive Utility & Service Charge Intelligence Report', marginX, 21);

  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184);
  doc.text(
    safeAscii(
      `Reporting Period: ${report.periodLabel}  |  Fleet: ${report.activeMeters.length}/${report.activeMeters.length} Active Meters`
    ),
    marginX,
    28
  );
  doc.text(
    safeAscii(`Generated: ${report.generatedAtLabel}  |  Total Ledger Entries: ${report.totalRecordsCount}`),
    marginX,
    33
  );

  // Right badge
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(52, 211, 153);
  doc.text('EXECUTIVE REPORT', pageWidth - marginX, 15, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(226, 232, 240);
  doc.text(`${report.redFlags.length} Flagged Items`, pageWidth - marginX, 22, {
    align: 'right',
  });
  doc.text(
    `Monday Compliance: ${report.mondayLoggedCount}/${report.mondayRequiredCount}`,
    pageWidth - marginX,
    28,
    { align: 'right' }
  );

  let y = 47;

  // --- SECTION 1: EXECUTIVE SUMMARY & KPI OVERVIEW ---
  y = drawSectionHeading(
    doc,
    '1. Executive Summary & KPI Overview',
    'Consolidated water extraction, electricity consumption, valuation, and fleet health metrics',
    marginX,
    y,
    contentWidth
  );

  const kpiCards = [
    {
      label: 'TOTAL WATER RECORDED',
      value: `${fmtNum(report.totals.totalWaterM3, 1)} m3`,
      sub: `Weekly: ${fmtNum(report.totals.totalWaterWeeklyM3, 0)} m3 | Daily: ${fmtNum(report.totals.totalWaterDailyM3, 0)} m3`,
      accent: [8, 145, 178] as [number, number, number],
    },
    {
      label: 'ESTIMATED WATER VALUE',
      value: fmtKsh(report.totals.estimatedWaterCostKsh),
      sub: `At KSh 95/m3 | @ KSh 150/m3 Billing: ${fmtKsh(report.totals.waterBillableValueKsh)}`,
      accent: [6, 182, 212] as [number, number, number],
    },
    {
      label: 'TOTAL POWER CONSUMED',
      value: `${fmtNum(report.totals.totalElectricityKwh, 1)} kWh`,
      sub: `Postpaid: ${fmtNum(report.totals.totalPostpaidKwh, 0)} | Prepaid: ${fmtNum(report.totals.totalPrepaidUnitsKwh, 0)} kWh`,
      accent: [217, 119, 6] as [number, number, number],
    },
    {
      label: 'POWER SPEND & BLENDED RATE',
      value: fmtKsh(report.totals.totalElectricityCostKsh),
      sub:
        report.totals.effectiveElectCostPerKwh > 0
          ? `Blended Power Rate: KSh ${fmtNum(report.totals.effectiveElectCostPerKwh, 2)} / kWh`
          : 'No electricity tariff recorded yet',
      accent: [245, 158, 11] as [number, number, number],
    },
    {
      label: 'TOTAL UTILITY SPEND (EST.)',
      value: fmtKsh(report.totals.combinedTotalCostKsh),
      sub: `Water + Commercial Electricity combined overhead`,
      accent: [5, 150, 105] as [number, number, number],
    },
    {
      label: 'ACTIVE METER FLEET STATUS',
      value: `${report.activeMeters.length} / ${report.activeMeters.length} Active`,
      sub: `${report.waterMetersCount} Water | ${report.powerMetersCount} Power | Mon: ${report.mondayLoggedCount}/${report.mondayRequiredCount}`,
      accent: [15, 23, 42] as [number, number, number],
    },
  ];

  const cardGap = 4;
  const cardW = (contentWidth - cardGap) / 2;
  const cardH = 21;

  kpiCards.forEach((card, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const cx = marginX + col * (cardW + cardGap);
    const cy = y + row * (cardH + 3.5);

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(cx, cy, cardW, cardH, 1.5, 1.5, 'FD');

    doc.setFillColor(...card.accent);
    doc.rect(cx, cy, 2, cardH, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(card.label, cx + 5, cy + 5.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text(safeAscii(card.value), cx + 5, cy + 12.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(71, 85, 105);
    doc.text(safeAscii(card.sub), cx + 5, cy + 17.5, {
      maxWidth: cardW - 8,
    });
  });

  y += Math.ceil(kpiCards.length / 2) * (cardH + 3.5) + 5;

  // --- SECTION 3A: FLIER CALLOUT NOTICES ---
  y = ensureSpace(y, 70);
  y = drawSectionHeading(
    doc,
    '2. Operational Fliers & Compliance Notices',
    'Key routine recording compliance status, billing schedule directives, and tariff benchmarks',
    marginX,
    y,
    contentWidth
  );

  report.fliers.forEach((flier) => {
    const bodyLines = doc.splitTextToSize(
      safeAscii(flier.body),
      contentWidth - 12
    );
    const highlightLines = doc.splitTextToSize(
      safeAscii(flier.highlights.join(' | ')),
      contentWidth - 12
    );
    const boxH = 13 + bodyLines.length * 3.8 + highlightLines.length * 3.8 + 4;

    y = ensureSpace(y, boxH + 3);

    const palette =
      flier.tone === 'amber'
        ? {
            bg: [255, 251, 235] as [number, number, number],
            border: [253, 230, 138] as [number, number, number],
            accent: [217, 119, 6] as [number, number, number],
            text: [146, 64, 14] as [number, number, number],
          }
        : flier.tone === 'cyan'
        ? {
            bg: [236, 254, 255] as [number, number, number],
            border: [165, 243, 252] as [number, number, number],
            accent: [8, 145, 178] as [number, number, number],
            text: [21, 94, 117] as [number, number, number],
          }
        : {
            bg: [236, 253, 245] as [number, number, number],
            border: [167, 243, 208] as [number, number, number],
            accent: [5, 150, 105] as [number, number, number],
            text: [6, 95, 70] as [number, number, number],
          };

    doc.setFillColor(...palette.bg);
    doc.setDrawColor(...palette.border);
    doc.roundedRect(marginX, y, contentWidth, boxH, 1.5, 1.5, 'FD');

    doc.setFillColor(...palette.accent);
    doc.rect(marginX, y, 2.5, boxH, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(...palette.accent);
    doc.text(safeAscii(flier.badge), marginX + 6, y + 5.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(safeAscii(flier.title), marginX + 6, y + 10.5, {
      maxWidth: contentWidth - 10,
    });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(51, 65, 85);
    doc.text(bodyLines, marginX + 6, y + 15);

    const hlY = y + 15 + bodyLines.length * 3.8 + 1.5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(...palette.text);
    doc.text(highlightLines, marginX + 6, hlY);

    y += boxH + 3.5;
  });

  // --- SECTION 3B: TARIFF ASSUMPTIONS & OPERATIONAL NOTES ---
  y = ensureSpace(y, 48);
  y += 2;
  y = drawSectionHeading(
    doc,
    '3. Operational Notes & Tariff Assumptions',
    'Standard valuation rates, billing schedules, and field observations recorded on meters',
    marginX,
    y,
    contentWidth
  );

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX, top: topMargin, bottom: bottomMargin },
    head: [['Tariff / Metric Parameter', 'Rate / Value', 'Application Basis']],
    body: report.tariffAssumptions.map((t) => [
      safeAscii(t.label),
      safeAscii(t.value),
      safeAscii(t.detail),
    ]),
    theme: 'grid',
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontSize: 8,
      fontStyle: 'bold',
      cellPadding: 2.5,
    },
    bodyStyles: {
      fontSize: 7.8,
      textColor: [30, 41, 59],
      cellPadding: 2.3,
    },
    columnStyles: {
      0: { cellWidth: 55, fontStyle: 'bold' },
      1: { cellWidth: 38, fontStyle: 'bold', textColor: [5, 150, 105] },
    },
  });

  y = getLastAutoTableY(doc, y + 30) + 5;

  if (report.operationalNotes.length > 0) {
    y = ensureSpace(y, 30);
    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX, top: topMargin, bottom: bottomMargin },
      head: [['Meter / Source', 'Date / Ref', 'Recorded Operational Note']],
      body: report.operationalNotes.map((n) => [
        safeAscii(n.source),
        safeAscii(n.date),
        safeAscii(n.note),
      ]),
      theme: 'striped',
      headStyles: {
        fillColor: [51, 65, 85],
        textColor: [255, 255, 255],
        fontSize: 7.8,
        fontStyle: 'bold',
        cellPadding: 2.2,
      },
      bodyStyles: {
        fontSize: 7.6,
        textColor: [51, 65, 85],
        cellPadding: 2,
      },
      columnStyles: {
        0: { cellWidth: 48, fontStyle: 'bold' },
        1: { cellWidth: 26 },
      },
    });
  }

  // =========================================================================
  // PAGE 2+: PICTORIAL DATA REPRESENTATIONS (CHARTS & GRAPHS)
  // =========================================================================
  doc.addPage();
  y = topMargin;

  y = drawSectionHeading(
    doc,
    '4. Pictorial Data Representations',
    'Visual spend allocation, fleet consumption ranking, and Week-over-Week utility trends',
    marginX,
    y,
    contentWidth
  );

  const chartSpecs = [
    {
      title: 'Chart 1: Utility Spend & Consumption Mix (Category & Top Meters)',
      url: charts.spendShareChartUrl,
    },
    {
      title: 'Chart 2: Weekly Water Consumption & Total Spend Trajectory (WoW)',
      url: charts.weeklyTrendChartUrl,
    },
    {
      title: 'Chart 3: All Active Meters Comparison (Estimated Cost & Volume)',
      url: charts.meterComparisonChartUrl,
    },
  ];

  for (const spec of chartSpecs) {
    const dims = await getImageAspectRatio(spec.url);
    const renderW = contentWidth;
    let renderH = (dims.h / dims.w) * renderW;
    const maxAllowedH = pageHeight - topMargin - bottomMargin - 10;
    if (renderH > maxAllowedH) {
      renderH = maxAllowedH;
    }

    y = ensureSpace(y, renderH + 9);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(30, 41, 59);
    doc.text(safeAscii(spec.title), marginX, y + 3);
    y += 5;

    doc.addImage(spec.url, 'PNG', marginX, y, renderW, renderH, undefined, 'FAST');
    y += renderH + 6;
  }

  // =========================================================================
  // RED FLAGS & ANOMALIES + ACTIONABLE RECOMMENDATIONS
  // =========================================================================
  doc.addPage();
  y = topMargin;

  y = drawSectionHeading(
    doc,
    '5. Red Flags & Anomaly Detection',
    'Consumption spikes (>20-28% above baseline), negative/rollover entries, and pending Monday logs',
    marginX,
    y,
    contentWidth
  );

  if (report.redFlags.length === 0) {
    doc.setFillColor(236, 253, 245);
    doc.setDrawColor(167, 243, 208);
    doc.roundedRect(marginX, y, contentWidth, 16, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(6, 95, 70);
    doc.text(
      'No critical anomalies or red flags detected across active meters.',
      marginX + 5,
      y + 9.5
    );
    y += 22;
  } else {
    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX, top: topMargin, bottom: bottomMargin },
      showHead: 'everyPage',
      head: [
        [
          'Severity',
          'Meter & Category',
          'Date',
          'Observed',
          'Baseline',
          'Deviation',
          'Diagnostic Summary',
        ],
      ],
      body: report.redFlags.map((rf) => [
        rf.severity.toUpperCase(),
        safeAscii(`${rf.meterName}\n(${rf.categoryLabel})`),
        safeAscii(rf.date),
        safeAscii(rf.observedLabel),
        safeAscii(rf.baselineLabel),
        safeAscii(rf.deviationLabel),
        safeAscii(rf.summary),
      ]),
      theme: 'grid',
      headStyles: {
        fillColor: [127, 29, 29],
        textColor: [255, 255, 255],
        fontSize: 7.5,
        fontStyle: 'bold',
        cellPadding: 2.3,
      },
      bodyStyles: {
        fontSize: 7.3,
        textColor: [30, 41, 59],
        cellPadding: 2.2,
        valign: 'top',
      },
      columnStyles: {
        0: { cellWidth: 16, fontStyle: 'bold', halign: 'center' },
        1: { cellWidth: 36, fontStyle: 'bold' },
        2: { cellWidth: 19 },
        3: { cellWidth: 20, halign: 'right' },
        4: { cellWidth: 20, halign: 'right' },
        5: { cellWidth: 18, halign: 'right', fontStyle: 'bold' },
        6: { cellWidth: 53 },
      },
      didParseCell: (hookData) => {
        if (hookData.section === 'body' && hookData.column.index === 0) {
          const val = String(hookData.cell.raw || '');
          if (val === 'HIGH') {
            hookData.cell.styles.textColor = [185, 28, 28];
            hookData.cell.styles.fillColor = [254, 242, 242];
          } else if (val === 'MEDIUM') {
            hookData.cell.styles.textColor = [180, 83, 9];
            hookData.cell.styles.fillColor = [255, 251, 235];
          } else {
            hookData.cell.styles.textColor = [71, 85, 105];
            hookData.cell.styles.fillColor = [248, 250, 252];
          }
        }
      },
    });
    y = getLastAutoTableY(doc, y + 40) + 8;
  }

  // --- SECTION 6: ACTIONABLE RECOMMENDATIONS ---
  y = ensureSpace(y, 55);
  y = drawSectionHeading(
    doc,
    '6. Actionable Recommendations',
    'Prioritized corrective actions tied directly to observed anomalies and operational gaps',
    marginX,
    y,
    contentWidth
  );

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX, top: topMargin, bottom: bottomMargin },
    showHead: 'everyPage',
    head: [['Priority', 'Focus Area', 'Recommended Action Plan', 'Target Meters / Scope']],
    body: report.recommendations.map((rec) => [
      rec.priority.toUpperCase(),
      safeAscii(rec.area),
      safeAscii(`${rec.title}\n${rec.action}`),
      safeAscii(rec.targetMeters),
    ]),
    theme: 'grid',
    headStyles: {
      fillColor: [6, 95, 70],
      textColor: [255, 255, 255],
      fontSize: 7.8,
      fontStyle: 'bold',
      cellPadding: 2.5,
    },
    bodyStyles: {
      fontSize: 7.6,
      textColor: [30, 41, 59],
      cellPadding: 2.4,
      valign: 'top',
    },
    columnStyles: {
      0: { cellWidth: 19, fontStyle: 'bold', halign: 'center' },
      1: { cellWidth: 32, fontStyle: 'bold' },
      2: { cellWidth: 85 },
      3: { cellWidth: 46 },
    },
    didParseCell: (hookData) => {
      if (hookData.section === 'body' && hookData.column.index === 0) {
        const val = String(hookData.cell.raw || '');
        if (val === 'HIGH') {
          hookData.cell.styles.textColor = [185, 28, 28];
          hookData.cell.styles.fillColor = [254, 242, 242];
        } else if (val === 'MEDIUM') {
          hookData.cell.styles.textColor = [180, 83, 9];
          hookData.cell.styles.fillColor = [255, 251, 235];
        } else {
          hookData.cell.styles.textColor = [6, 95, 70];
          hookData.cell.styles.fillColor = [236, 253, 245];
        }
      }
    },
  });

  // =========================================================================
  // APPENDIX: ALL-METERS SUMMARY & DETAILED RECORD LEDGERS
  // =========================================================================
  doc.addPage();
  y = topMargin;

  y = drawSectionHeading(
    doc,
    '7. Detailed Utility Ledger Appendix',
    `Complete active fleet summary (${report.activeMeters.length} meters) and itemized historical logs`,
    marginX,
    y,
    contentWidth
  );

  // 7.1 Fleet Master Summary
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text('7.1 Active Meter Fleet Master Summary', marginX, y + 2);
  y += 4.5;

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX, top: topMargin, bottom: bottomMargin },
    showHead: 'everyPage',
    head: [
      [
        'Meter Name',
        'Category',
        'Schedule',
        'Logs',
        'Total Usage',
        'Latest Date',
        'Latest Value',
        'Est. Spend (KSh)',
      ],
    ],
    body: report.meterSummaries.map((m) => [
      safeAscii(m.meterName),
      safeAscii(m.categoryLabel),
      safeAscii(m.schedule),
      String(m.recordsCount),
      `${fmtNum(m.totalUsage, 1)} ${m.unit}`,
      safeAscii(m.latestDate),
      safeAscii(m.latestReadingValue),
      fmtKsh(m.estimatedValueKsh),
    ]),
    theme: 'striped',
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontSize: 7.4,
      fontStyle: 'bold',
      cellPadding: 2.2,
    },
    bodyStyles: {
      fontSize: 7.2,
      textColor: [30, 41, 59],
      cellPadding: 2,
    },
    columnStyles: {
      0: { cellWidth: 42, fontStyle: 'bold' },
      1: { cellWidth: 26 },
      2: { cellWidth: 22 },
      3: { cellWidth: 11, halign: 'center' },
      4: { cellWidth: 21, halign: 'right', fontStyle: 'bold' },
      5: { cellWidth: 18 },
      6: { cellWidth: 20, halign: 'right' },
      7: { cellWidth: 22, halign: 'right', fontStyle: 'bold' },
    },
  });

  y = getLastAutoTableY(doc, y + 40) + 8;

  const meterNameLookup = new Map(
    (report.activeMeters.length > 0
      ? report.activeMeters
      : getActiveMetersCatalog()
    ).map((m) => [m.id, m.name])
  );

  // 7.2 Weekly Water Ledger
  y = ensureSpace(y, 30);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `7.2 Weekly Water Meter Readings (${report.weeklyWaterSorted.length} records)`,
    marginX,
    y + 2
  );
  y += 4.5;

  if (report.weeklyWaterSorted.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('No weekly water meter readings recorded.', marginX, y + 4);
    y += 10;
  } else {
    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX, top: topMargin, bottom: bottomMargin },
      showHead: 'everyPage',
      head: [
        [
          'End Date',
          'Period Label',
          'Meter Name',
          'Start (m3)',
          'End (m3)',
          'Usage (m3)',
          'Value @ 95 (KSh)',
        ],
      ],
      body: report.weeklyWaterSorted.map((r) => [
        safeAscii(r.date),
        safeAscii(r.displayPeriod || `${r.startDate || ''} - ${r.endDate || r.date}`),
        safeAscii(meterNameLookup.get(r.meterId) || r.meterId),
        fmtNum(r.previousReading, 2),
        fmtNum(r.endReading, 2),
        fmtNum(r.consumption, 2),
        fmtKsh(r.consumption * 95),
      ]),
      theme: 'grid',
      headStyles: {
        fillColor: [8, 145, 178],
        textColor: [255, 255, 255],
        fontSize: 7.4,
        fontStyle: 'bold',
        cellPadding: 2,
      },
      bodyStyles: {
        fontSize: 7.1,
        textColor: [30, 41, 59],
        cellPadding: 1.8,
      },
      columnStyles: {
        0: { cellWidth: 20 },
        1: { cellWidth: 38 },
        2: { cellWidth: 44, fontStyle: 'bold' },
        3: { cellWidth: 18, halign: 'right' },
        4: { cellWidth: 18, halign: 'right' },
        5: { cellWidth: 18, halign: 'right', fontStyle: 'bold' },
        6: { cellWidth: 26, halign: 'right' },
      },
    });
    y = getLastAutoTableY(doc, y + 30) + 8;
  }

  // 7.3 Daily Water Ledger (TTA & WRA)
  y = ensureSpace(y, 30);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `7.3 Daily Special Water Readings - TTA / WRA (${report.dailyWaterSorted.length} records)`,
    marginX,
    y + 2
  );
  y += 4.5;

  if (report.dailyWaterSorted.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('No daily special water readings recorded.', marginX, y + 4);
    y += 10;
  } else {
    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX, top: topMargin, bottom: bottomMargin },
      showHead: 'everyPage',
      head: [
        [
          'Date',
          'Meter Name',
          'Start Read',
          'End Read',
          'Day (m3)',
          'Night (m3)',
          '24h Total (m3)',
          'Value @ 95 (KSh)',
        ],
      ],
      body: report.dailyWaterSorted.map((r) => [
        safeAscii(r.displayDate || r.date),
        safeAscii(meterNameLookup.get(r.meterId) || r.meterId),
        fmtNum(r.startReading, 1),
        fmtNum(r.endReading, 1),
        fmtNum(r.dayConsumption, 1),
        fmtNum(r.nightConsumption, 1),
        fmtNum(r.totalConsumption, 1),
        fmtKsh(r.totalConsumption * 95),
      ]),
      theme: 'grid',
      headStyles: {
        fillColor: [2, 132, 199],
        textColor: [255, 255, 255],
        fontSize: 7.4,
        fontStyle: 'bold',
        cellPadding: 2,
      },
      bodyStyles: {
        fontSize: 7.1,
        textColor: [30, 41, 59],
        cellPadding: 1.8,
      },
      columnStyles: {
        0: { cellWidth: 21 },
        1: { cellWidth: 36, fontStyle: 'bold' },
        2: { cellWidth: 20, halign: 'right' },
        3: { cellWidth: 20, halign: 'right' },
        4: { cellWidth: 18, halign: 'right' },
        5: { cellWidth: 19, halign: 'right' },
        6: { cellWidth: 22, halign: 'right', fontStyle: 'bold' },
        7: { cellWidth: 26, halign: 'right' },
      },
    });
    y = getLastAutoTableY(doc, y + 30) + 8;
  }

  // 7.4 Postpaid Commercial Electricity
  y = ensureSpace(y, 28);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `7.4 Postpaid Commercial Electricity Readings (${report.postpaidSorted.length} records)`,
    marginX,
    y + 2
  );
  y += 4.5;

  if (report.postpaidSorted.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      'No postpaid KPLC electricity readings logged for the current period.',
      marginX,
      y + 4
    );
    y += 10;
  } else {
    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX, top: topMargin, bottom: bottomMargin },
      showHead: 'everyPage',
      head: [
        [
          'Date',
          'Meter Name',
          'Prev (kWh)',
          'End (kWh)',
          'Usage (kWh)',
          'Tariff',
          'Bill Amount (KSh)',
        ],
      ],
      body: report.postpaidSorted.map((r) => [
        safeAscii(r.date),
        safeAscii(meterNameLookup.get(r.meterId) || r.meterId),
        fmtNum(r.previousReading, 1),
        fmtNum(r.endReading, 1),
        fmtNum(r.consumption, 1),
        fmtNum(r.tariffRateKsh, 2),
        fmtKsh(r.billAmountKsh),
      ]),
      theme: 'grid',
      headStyles: {
        fillColor: [217, 119, 6],
        textColor: [255, 255, 255],
        fontSize: 7.4,
        fontStyle: 'bold',
        cellPadding: 2,
      },
      bodyStyles: {
        fontSize: 7.1,
        textColor: [30, 41, 59],
        cellPadding: 1.8,
      },
      columnStyles: {
        0: { cellWidth: 21 },
        1: { cellWidth: 50, fontStyle: 'bold' },
        2: { cellWidth: 21, halign: 'right' },
        3: { cellWidth: 21, halign: 'right' },
        4: { cellWidth: 21, halign: 'right', fontStyle: 'bold' },
        5: { cellWidth: 18, halign: 'right' },
        6: { cellWidth: 30, halign: 'right', fontStyle: 'bold' },
      },
    });
    y = getLastAutoTableY(doc, y + 30) + 8;
  }

  // 7.5 Prepaid Token Purchases
  y = ensureSpace(y, 28);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `7.5 Prepaid Electricity Token Purchases (${report.prepaidSorted.length} records)`,
    marginX,
    y + 2
  );
  y += 4.5;

  if (report.prepaidSorted.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      'No prepaid KPLC token purchases recorded for the current period.',
      marginX,
      y + 4
    );
  } else {
    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX, top: topMargin, bottom: bottomMargin },
      showHead: 'everyPage',
      head: [
        [
          'Date',
          'Prepaid Meter Name',
          'Token Reference',
          'Units (kWh)',
          'Net Value (KSh)',
          'Gross Paid (KSh)',
          'Eff. Rate',
        ],
      ],
      body: report.prepaidSorted.map((r) => [
        safeAscii(r.date),
        safeAscii(meterNameLookup.get(r.meterId) || r.meterId),
        safeAscii(r.tokenNumber || '-'),
        fmtNum(r.tokenUnitsKwh, 1),
        fmtKsh(r.netTokenAmountKsh),
        fmtKsh(r.grossAmountKsh),
        `${fmtNum(r.effectiveRateKshPerKwh, 2)}`,
      ]),
      theme: 'grid',
      headStyles: {
        fillColor: [5, 150, 105],
        textColor: [255, 255, 255],
        fontSize: 7.4,
        fontStyle: 'bold',
        cellPadding: 2,
      },
      bodyStyles: {
        fontSize: 7.1,
        textColor: [30, 41, 59],
        cellPadding: 1.8,
      },
      columnStyles: {
        0: { cellWidth: 20 },
        1: { cellWidth: 44, fontStyle: 'bold' },
        2: { cellWidth: 34 },
        3: { cellWidth: 19, halign: 'right', fontStyle: 'bold' },
        4: { cellWidth: 23, halign: 'right' },
        5: { cellWidth: 24, halign: 'right', fontStyle: 'bold' },
        6: { cellWidth: 18, halign: 'right' },
      },
    });
  }

  // =========================================================================
  // GLOBAL RUNNING HEADER (PAGES 2+) & FOOTER (ALL PAGES)
  // =========================================================================
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);

    // Top mini running header on pages 2..N
    if (p > 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(0, 0, pageWidth, 13, 'F');
      doc.setDrawColor(226, 232, 240);
      doc.line(marginX, 13, pageWidth - marginX, 13);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(15, 23, 42);
      doc.text('GATHONI PARK FARM', marginX, 8.5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(100, 116, 139);
      doc.text(
        safeAscii(`Executive Utility Report | ${report.periodLabel}`),
        pageWidth - marginX,
        8.5,
        { align: 'right' }
      );
    }

    // Bottom footer across all pages
    doc.setDrawColor(226, 232, 240);
    doc.line(marginX, pageHeight - 13, pageWidth - marginX, pageHeight - 13);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      safeAscii(`Gathoni Park Farm Utility Ledger | Generated ${report.generatedAtLabel}`),
      marginX,
      pageHeight - 7.5
    );
    doc.setFont('helvetica', 'bold');
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, pageHeight - 7.5, {
      align: 'right',
    });
  }

  const stamp = report.generatedAtIso.slice(0, 10);
  doc.save(`GPF_Executive_Utility_Report_${stamp}.pdf`);
}
