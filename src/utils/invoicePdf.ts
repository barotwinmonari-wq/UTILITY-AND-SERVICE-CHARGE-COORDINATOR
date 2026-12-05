import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { WaterBillingInvoice } from '../types';
import { formatInvoiceDate } from './waterBilling';

function formatPdfNum(val: number, decimals: number = 2): string {
  return new Intl.NumberFormat('en-KE', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(val);
}

function formatPdfKsh(amount: number): string {
  return `KSH ${formatPdfNum(amount, 2)}`;
}

function sanitizeFileSlug(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function getLastAutoTableY(doc: jsPDF, fallbackY: number): number {
  const anyDoc = doc as unknown as { lastAutoTable?: { finalY?: number } };
  return anyDoc.lastAutoTable?.finalY ?? fallbackY;
}

/**
 * Renders a single itemized water meter invoice onto the current page of a jsPDF document.
 */
function renderSingleInvoicePage(
  doc: jsPDF,
  invoice: WaterBillingInvoice
): void {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;

  // Top Header Band
  doc.setFillColor(15, 23, 42); // Slate-900
  doc.rect(0, 0, pageWidth, 34, 'F');

  // Emerald accent strip
  doc.setFillColor(5, 150, 105); // Emerald-600
  doc.rect(0, 34, pageWidth, 2, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('GATHONI PARK FARM', marginX, 15);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(203, 213, 225);
  doc.text('Utility & Water Service Charge Management', marginX, 22);
  doc.text('Water Meter Consumption Invoice (KSH Billing)', marginX, 27.5);

  // Right Header: INVOICE Badge + Number
  doc.setTextColor(52, 211, 153);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('WATER INVOICE', pageWidth - marginX, 15, { align: 'right' });

  doc.setTextColor(248, 250, 252);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Invoice No: ${invoice.invoiceNumber}`, pageWidth - marginX, 22, {
    align: 'right',
  });
  doc.text(
    `Issue Date: ${formatInvoiceDate(invoice.issueDate)}`,
    pageWidth - marginX,
    27.5,
    { align: 'right' }
  );

  // Meter & Billing Details Box
  let cursorY = 45;
  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(marginX, cursorY, contentWidth, 34, 2, 2, 'FD');

  const midX = marginX + contentWidth * 0.56;

  // Left side: Meter Name & Station
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('BILLED METER & STATION', marginX + 5, cursorY + 7);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42);
  doc.text(invoice.meterName, marginX + 5, cursorY + 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  const stationLines = doc.splitTextToSize(
    `Station: ${invoice.stationLocation}`,
    contentWidth * 0.52
  );
  doc.text(stationLines, marginX + 5, cursorY + 20.5);

  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(`Meter ID: ${invoice.meterId}`, marginX + 5, cursorY + 29.5);

  // Vertical divider inside info box
  doc.setDrawColor(226, 232, 240);
  doc.line(midX - 4, cursorY + 4, midX - 4, cursorY + 30);

  // Right side: Billing Period & Cycle
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('BILLING PERIOD & CYCLE', midX, cursorY + 7);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `${formatInvoiceDate(invoice.startDate)}  to  ${formatInvoiceDate(invoice.endDate)}`,
    midX,
    cursorY + 14
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(5, 150, 105);
  doc.text(`Cycle: ${invoice.cycleLabel}`, midX, cursorY + 20.5);

  doc.setTextColor(71, 85, 105);
  doc.text(
    `Tariff Rate: ${formatPdfNum(invoice.ratePerM3Ksh, 2)} KSH / m3`,
    midX,
    cursorY + 29.5
  );

  cursorY += 42;

  // Reading & Charge Calculation Table (Primary Itemized Summary)
  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
    head: [
      [
        'Description',
        'Opening Reading (m3)',
        'Closing Reading (m3)',
        'Consumption (m3)',
        'Unit Rate (KSH/m3)',
        'Amount Due (KSH)',
      ],
    ],
    body: [
      [
        `${invoice.meterName}\n${invoice.stationLocation}`,
        formatPdfNum(invoice.openingReading, 2),
        formatPdfNum(invoice.closingReading, 2),
        formatPdfNum(invoice.consumptionM3, 2),
        formatPdfNum(invoice.ratePerM3Ksh, 2),
        formatPdfKsh(invoice.totalAmountKsh),
      ],
    ],
    theme: 'grid',
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5,
      halign: 'left',
      cellPadding: 3.5,
    },
    bodyStyles: {
      fontSize: 9,
      textColor: [15, 23, 42],
      cellPadding: 4,
      valign: 'middle',
    },
    columnStyles: {
      0: { cellWidth: 52 },
      1: { halign: 'right', fontStyle: 'normal' },
      2: { halign: 'right', fontStyle: 'normal' },
      3: { halign: 'right', fontStyle: 'bold' },
      4: { halign: 'right' },
      5: { halign: 'right', fontStyle: 'bold', textColor: [5, 150, 105] },
    },
  });

  cursorY = getLastAutoTableY(doc, cursorY + 30) + 8;

  // Total Amount Due Callout Box
  const summaryWidth = 84;
  const summaryX = pageWidth - marginX - summaryWidth;
  doc.setFillColor(236, 253, 245); // Emerald-50
  doc.setDrawColor(167, 243, 208); // Emerald-200
  doc.roundedRect(summaryX, cursorY, summaryWidth, 26, 2, 2, 'FD');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Total Consumption:', summaryX + 5, cursorY + 8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(
    `${formatPdfNum(invoice.consumptionM3, 2)} m3`,
    summaryX + summaryWidth - 5,
    cursorY + 8,
    { align: 'right' }
  );

  doc.setDrawColor(167, 243, 208);
  doc.line(summaryX + 5, cursorY + 12, summaryX + summaryWidth - 5, cursorY + 12);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(6, 95, 70);
  doc.text('TOTAL AMOUNT DUE:', summaryX + 5, cursorY + 20);
  doc.setFontSize(12);
  doc.text(
    formatPdfKsh(invoice.totalAmountKsh),
    summaryX + summaryWidth - 5,
    cursorY + 20,
    { align: 'right' }
  );

  // Formula & Calculation Verification on the Left of Total Box
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text('Calculation Breakdown', marginX, cursorY + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Consumption = Closing (${formatPdfNum(invoice.closingReading, 2)}) - Opening (${formatPdfNum(invoice.openingReading, 2)}) = ${formatPdfNum(invoice.consumptionM3, 2)} m3`,
    marginX,
    cursorY + 12.5
  );
  doc.text(
    `Charge = ${formatPdfNum(invoice.consumptionM3, 2)} m3 x ${formatPdfNum(invoice.ratePerM3Ksh, 2)} KSH/m3 = ${formatPdfKsh(invoice.totalAmountKsh)}`,
    marginX,
    cursorY + 18.5
  );

  if (invoice.sourceNote) {
    const noteLines = doc.splitTextToSize(
      `Tracker Source: ${invoice.sourceNote}`,
      contentWidth - summaryWidth - 8
    );
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(noteLines, marginX, cursorY + 24.5);
  }

  cursorY += 35;

  // Optional Itemized Meter Reading Log Breakdown (when readings exist)
  if (invoice.lineItems && invoice.lineItems.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `Recorded Meter Readings in Period (${invoice.lineItems.length} entr${invoice.lineItems.length === 1 ? 'y' : 'ies'})`,
      marginX,
      cursorY
    );
    cursorY += 3;

    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX, bottom: 26 },
      head: [
        [
          'Period / Date',
          'Start Reading (m3)',
          'End Reading (m3)',
          'Logged Usage (m3)',
          'Line Charge @ Rate (KSH)',
        ],
      ],
      body: invoice.lineItems.map((item) => [
        item.label,
        formatPdfNum(item.startReading, 2),
        formatPdfNum(item.endReading, 2),
        formatPdfNum(item.consumption, 2),
        formatPdfKsh(item.consumption * invoice.ratePerM3Ksh),
      ]),
      theme: 'striped',
      headStyles: {
        fillColor: [241, 245, 249],
        textColor: [51, 65, 85],
        fontStyle: 'bold',
        fontSize: 8,
        cellPadding: 2.5,
      },
      bodyStyles: {
        fontSize: 8,
        textColor: [51, 65, 85],
        cellPadding: 2.2,
      },
      columnStyles: {
        0: { cellWidth: 55 },
        1: { halign: 'right' },
        2: { halign: 'right' },
        3: { halign: 'right', fontStyle: 'bold' },
        4: { halign: 'right' },
      },
    });

    cursorY = getLastAutoTableY(doc, cursorY + 20) + 10;
  }

  // Footer & Sign-off (kept cleanly at bottom of page)
  const footerY = Math.max(cursorY + 4, pageHeight - 24);
  if (footerY <= pageHeight - 10) {
    doc.setDrawColor(226, 232, 240);
    doc.line(marginX, pageHeight - 22, pageWidth - marginX, pageHeight - 22);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('Prepared By: ___________________________', marginX, pageHeight - 14);
    doc.text(
      'Approved By: ___________________________',
      marginX + 72,
      pageHeight - 14
    );
    doc.text(
      `Gathoni Park Farm · Generated ${formatInvoiceDate(invoice.issueDate)}`,
      pageWidth - marginX,
      pageHeight - 14,
      { align: 'right' }
    );
  }
}

/**
 * Generates and downloads a single itemized Water Meter Invoice PDF.
 */
export function downloadSingleWaterInvoicePdf(
  invoice: WaterBillingInvoice
): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  renderSingleInvoicePage(doc, invoice);

  const fileSlug = sanitizeFileSlug(
    `${invoice.meterName}_${invoice.startDate}_to_${invoice.endDate}`
  );
  doc.save(`GPF_Water_Invoice_${fileSlug}.pdf`);
}

/**
 * Generates and downloads a consolidated End-of-Month PDF containing:
 * - Page 1: Consolidated EOM Water Billing Summary Schedule across all meters
 * - Subsequent pages: One itemized invoice per meter/cycle
 */
export function downloadBatchWaterInvoicesPdf(
  invoices: WaterBillingInvoice[],
  monthLabel: string
): void {
  if (invoices.length === 0) return;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;

  // Page 1 Header
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 34, 'F');
  doc.setFillColor(5, 150, 105);
  doc.rect(0, 34, pageWidth, 2, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('GATHONI PARK FARM', marginX, 15);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `Automated End-of-Month Water Billing Schedule - ${monthLabel}`,
    marginX,
    22.5
  );
  doc.text(
    'Standard Rate: 150.00 KSH / m3 (TTA Bi-Monthly 1st-15th & 16th-End)',
    marginX,
    28
  );

  doc.setTextColor(52, 211, 153);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('EOM SUMMARY', pageWidth - marginX, 15, { align: 'right' });
  doc.setTextColor(248, 250, 252);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`${invoices.length} Invoices Compiled`, pageWidth - marginX, 22.5, {
    align: 'right',
  });

  const totalConsumption = invoices.reduce((acc, inv) => acc + inv.consumptionM3, 0);
  const totalAmount = invoices.reduce((acc, inv) => acc + inv.totalAmountKsh, 0);

  // Summary KPI Strip
  let cursorY = 44;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(marginX, cursorY, contentWidth, 20, 2, 2, 'FD');

  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('BILLING MONTH', marginX + 6, cursorY + 7);
  doc.text('TOTAL METERED VOLUME', marginX + 66, cursorY + 7);
  doc.text('TOTAL AMOUNT BILLED', marginX + 128, cursorY + 7);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(monthLabel, marginX + 6, cursorY + 14.5);
  doc.text(`${formatPdfNum(totalConsumption, 2)} m3`, marginX + 66, cursorY + 14.5);
  doc.setTextColor(5, 150, 105);
  doc.text(formatPdfKsh(totalAmount), marginX + 128, cursorY + 14.5);

  cursorY += 27;

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX, bottom: 24 },
    head: [
      [
        'Meter & Station',
        'Billing Period',
        'Opening (m3)',
        'Closing (m3)',
        'Usage (m3)',
        'Rate',
        'Total Due (KSH)',
      ],
    ],
    body: invoices.map((inv) => [
      `${inv.meterName}\n(${inv.cycleType.startsWith('bimonthly') ? inv.cycleLabel : 'Full Month'})`,
      `${formatInvoiceDate(inv.startDate)} -\n${formatInvoiceDate(inv.endDate)}`,
      formatPdfNum(inv.openingReading, 2),
      formatPdfNum(inv.closingReading, 2),
      formatPdfNum(inv.consumptionM3, 2),
      formatPdfNum(inv.ratePerM3Ksh, 0),
      formatPdfKsh(inv.totalAmountKsh),
    ]),
    foot: [
      [
        'TOTAL',
        `${invoices.length} Billing Periods`,
        '',
        '',
        formatPdfNum(totalConsumption, 2),
        '150',
        formatPdfKsh(totalAmount),
      ],
    ],
    theme: 'grid',
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
      cellPadding: 3,
    },
    bodyStyles: {
      fontSize: 8,
      textColor: [30, 41, 59],
      cellPadding: 2.8,
      valign: 'middle',
    },
    footStyles: {
      fillColor: [236, 253, 245],
      textColor: [6, 95, 70],
      fontStyle: 'bold',
      fontSize: 8.5,
      cellPadding: 3,
    },
    columnStyles: {
      0: { cellWidth: 46 },
      1: { cellWidth: 32 },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right', fontStyle: 'bold' },
      5: { halign: 'right' },
      6: { halign: 'right', fontStyle: 'bold' },
    },
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Individual itemized invoices follow on subsequent pages.',
    marginX,
    pageHeight - 12
  );

  // Subsequent pages: individual itemized invoices
  invoices.forEach((inv) => {
    doc.addPage();
    renderSingleInvoicePage(doc, inv);
  });

  const slug = sanitizeFileSlug(monthLabel);
  doc.save(`GPF_EOM_Water_Invoices_${slug}.pdf`);
}
