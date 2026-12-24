import { jsPDF } from 'jspdf';
import {
  formatDecisionShort,
  formatOverallStatus,
  formatTimestamp,
  normalizeDecision,
  type FormSubmission,
  type ProductForm,
} from '../types/models';
import { getImageDimensions, loadStaticImageAsDataUrl } from './imageUtils';

const BLUSH_RGB: [number, number, number] = [239, 164, 169]; // #efa4a9
const INK_RGB: [number, number, number] = [54, 51, 51]; // #363333
const MUTED_RGB: [number, number, number] = [110, 103, 103];
const LINE_RGB: [number, number, number] = [228, 221, 220];
const PANEL_RGB: [number, number, number] = [252, 246, 246];
const APPROVE_RGB: [number, number, number] = [22, 101, 52];
const REJECT_RGB: [number, number, number] = [153, 27, 27];
const AMBER_RGB: [number, number, number] = [146, 64, 14];

export async function downloadSubmissionPdf(
  form: ProductForm,
  submission: FormSubmission,
  assetDataUrls: Record<string, string>,
): Promise<void> {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 40;
  const contentWidth = pageWidth - margin * 2;

  // Header Banner (#efa4a9) with SOIE logo
  doc.setFillColor(...BLUSH_RGB);
  doc.rect(0, 0, pageWidth, 88, 'F');

  const logoDataUrl = await loadStaticImageAsDataUrl('/assets/aistudio/Soie_Logo_b0c116bc.png');
  if (logoDataUrl) {
    try {
      const dims = await getImageDimensions(logoDataUrl);
      const targetHeight = 40;
      const targetWidth = Math.min(180, (dims.width / dims.height) * targetHeight);
      doc.addImage(logoDataUrl, 'PNG', margin, 24, targetWidth, targetHeight);
    } catch {
      doc.setTextColor(...INK_RGB);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(22);
      doc.text('SOIE', margin, 50);
    }
  } else {
    doc.setTextColor(...INK_RGB);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(22);
    doc.text('SOIE', margin, 50);
  }

  doc.setTextColor(...INK_RGB);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('Product Finalisation Form', pageWidth - margin, 40, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text('Locked Manufacturing Approval Record', pageWidth - margin, 56, { align: 'right' });

  let y = 112;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 52) {
      doc.addPage();
      doc.setFillColor(...BLUSH_RGB);
      doc.rect(0, 0, pageWidth, 10, 'F');
      y = 38;
    }
  };

  // Document Title & PO Strip
  doc.setTextColor(...INK_RGB);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  const titleLines = doc.splitTextToSize(form.title, contentWidth) as string[];
  doc.text(titleLines, margin, y);
  y += titleLines.length * 22 + 4;

  // Overall status banner
  const statusColor =
    submission.overallStatus === 'approved'
      ? APPROVE_RGB
      : submission.overallStatus === 'changes_required'
        ? REJECT_RGB
        : AMBER_RGB;

  doc.setFillColor(...PANEL_RGB);
  doc.setDrawColor(...LINE_RGB);
  doc.roundedRect(margin, y, contentWidth, 68, 4, 4, 'FD');

  const metaCols = [
    { label: 'PO NUMBER', value: form.poNumber || '-' },
    { label: 'STYLE CODE', value: form.styleCode || '-' },
    { label: 'SEASON', value: form.season || '-' },
    { label: 'TENTATIVE COLORS', value: `${submission.tentativeColorCount} Colour(s)` },
  ];
  const colWidth = contentWidth / 4;
  metaCols.forEach((col, i) => {
    const cx = margin + 12 + i * colWidth;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED_RGB);
    doc.text(col.label, cx, y + 20);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...INK_RGB);
    const valLines = doc.splitTextToSize(col.value, colWidth - 16) as string[];
    doc.text(valLines[0] || '-', cx, y + 36);
  });

  doc.setDrawColor(...LINE_RGB);
  doc.line(margin + 12, y + 45, margin + contentWidth - 12, y + 45);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...MUTED_RGB);
  doc.text('OVERALL DECISION:', margin + 12, y + 59);
  doc.setTextColor(...statusColor);
  doc.text(formatOverallStatus(submission.overallStatus), margin + 108, y + 59);
  doc.setTextColor(...MUTED_RGB);
  doc.setFont('helvetica', 'normal');
  doc.text(
    `Locked ${formatTimestamp(submission.submittedAt, submission.submittedAtIso)}`,
    margin + contentWidth - 12,
    y + 59,
    { align: 'right' },
  );

  y += 88;

  // Reviewer Details
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...INK_RGB);
  doc.text('Reviewer & Launch Details', margin, y);
  y += 12;
  doc.setDrawColor(...LINE_RGB);
  doc.line(margin, y, margin + contentWidth, y);
  y += 16;

  doc.setFontSize(9.5);
  const drawKeyValue = (label: string, value: string, x: number, width: number) => {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...MUTED_RGB);
    doc.text(label, x, y);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...INK_RGB);
    const lines = doc.splitTextToSize(value || '-', width) as string[];
    doc.text(lines, x, y + 13);
    return lines.length * 12 + 18;
  };

  const h1 = drawKeyValue('Reviewer Name', submission.customerName, margin, contentWidth / 2 - 12);
  const h2 = drawKeyValue(
    'Email Address',
    submission.customerEmail,
    margin + contentWidth / 2,
    contentWidth / 2 - 12,
  );
  y += Math.max(h1, h2);

  if (submission.colorwayNotes) {
    y += drawKeyValue('Colorway / Launch Notes', submission.colorwayNotes, margin, contentWidth);
  }
  if (form.fabricSummary) {
    y += drawKeyValue('Fabric / Specification Summary', form.fabricSummary, margin, contentWidth);
  }
  if (submission.generalComment) {
    y += drawKeyValue('General Feedback', submission.generalComment, margin, contentWidth);
  }

  y += 8;

  // Garment Spec Items & Feedback
  ensureSpace(40);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...INK_RGB);
  doc.text('Specification Review & Item Feedback', margin, y);
  y += 10;
  doc.setDrawColor(...LINE_RGB);
  doc.line(margin, y, margin + contentWidth, y);
  y += 16;

  for (let i = 0; i < form.specItems.length; i++) {
    const spec = form.specItems[i];
    const fb = submission.itemFeedback.find((item) => item.specId === spec.id);
    const imgData = spec.assetId ? assetDataUrls[spec.assetId] : undefined;

    const norm = normalizeDecision(fb?.decision);
    const isApproved = norm === 'yes';
    const decisionLabel =
      norm === 'yes'
        ? 'YES — CAN BE LAUNCHED AS-IS'
        : norm === 'maybe'
          ? 'MAYBE — NEEDS REVIEW'
          : 'NO — HOLD / REJECT';
    const decColor = norm === 'yes' ? APPROVE_RGB : norm === 'maybe' ? AMBER_RGB : REJECT_RGB;
    const justificationText = fb?.justification || fb?.reason || '-';
    const remarkText = fb?.remark || fb?.comment || '-';
    const colorList = Array.isArray(fb?.colors) ? [...fb.colors] : [];
    if (fb?.otherColor) colorList.push(`Other: ${fb.otherColor}`);
    const colorsLine =
      isApproved && (fb?.colorCount || colorList.length > 0)
        ? `${fb?.colorCount ?? 0} colour(s)${colorList.length > 0 ? ` — ${colorList.join(', ')}` : ''}`
        : '';

    const textColW = contentWidth - (imgData ? 142 : 28);
    const descLines = spec.description ? (doc.splitTextToSize(spec.description, textColW) as string[]) : [];
    const justLines = doc.splitTextToSize(`Justification: ${justificationText}`, textColW) as string[];
    const colorLines = colorsLine ? (doc.splitTextToSize(`Colorways: ${colorsLine}`, textColW) as string[]) : [];
    const remarkLines = doc.splitTextToSize(`Remark: ${remarkText}`, textColW) as string[];

    const cardHeight = Math.max(
      imgData ? 124 : 92,
      46 +
        descLines.length * 11 +
        (descLines.length ? 4 : 0) +
        justLines.length * 11 +
        4 +
        colorLines.length * 11 +
        (colorLines.length ? 4 : 0) +
        remarkLines.length * 11 +
        14,
    );

    ensureSpace(cardHeight + 14);

    doc.setDrawColor(...LINE_RGB);
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(margin, y, contentWidth, cardHeight, 4, 4, 'FD');

    let textX = margin + 14;
    if (imgData) {
      try {
        const dims = await getImageDimensions(imgData);
        const boxW = 104;
        const boxH = Math.min(96, cardHeight - 24);
        const ratio = Math.min(boxW / dims.width, boxH / dims.height);
        const drawW = dims.width * ratio;
        const drawH = dims.height * ratio;
        const imgX = margin + 12 + (boxW - drawW) / 2;
        const imgY = y + 12 + (boxH - drawH) / 2;
        doc.setFillColor(250, 248, 247);
        doc.rect(margin + 12, y + 12, boxW, boxH, 'F');
        doc.addImage(imgData, 'JPEG', imgX, imgY, drawW, drawH);
      } catch {
        // Ignore unreadable image safely
      }
      textX = margin + 130;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...INK_RGB);
    doc.text(`${i + 1}. Style ${spec.title}`, textX, y + 22);

    doc.setFontSize(8.2);
    doc.setTextColor(...decColor);
    doc.text(decisionLabel, margin + contentWidth - 14, y + 22, { align: 'right' });

    let ty = y + 36;
    if (descLines.length > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.6);
      doc.setTextColor(...MUTED_RGB);
      doc.text(descLines, textX, ty);
      ty += descLines.length * 11 + 4;
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(...INK_RGB);
    doc.text(justLines, textX, ty);
    ty += justLines.length * 11 + 4;

    if (colorLines.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.6);
      doc.setTextColor(...INK_RGB);
      doc.text(colorLines, textX, ty);
      ty += colorLines.length * 11 + 4;
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.6);
    doc.setTextColor(...MUTED_RGB);
    doc.text(remarkLines, textX, ty);

    y += cardHeight + 12;
  }

  // Digital Signature Block
  ensureSpace(135);
  y += 6;
  doc.setFillColor(...PANEL_RGB);
  doc.setDrawColor(...LINE_RGB);
  doc.roundedRect(margin, y, contentWidth, 118, 4, 4, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...INK_RGB);
  doc.text('Digital Sign-Off (Locked & Immutable)', margin + 14, y + 22);

  if (submission.signatureType === 'drawn' && submission.signatureDataUrl) {
    try {
      doc.setFillColor(255, 255, 255);
      doc.rect(margin + 14, y + 32, 210, 56, 'F');
      doc.setDrawColor(...LINE_RGB);
      doc.rect(margin + 14, y + 32, 210, 56, 'S');
      doc.addImage(submission.signatureDataUrl, 'PNG', margin + 20, y + 36, 198, 48);
    } catch {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(16);
      doc.text(submission.signedName, margin + 20, y + 66);
    }
  } else {
    doc.setFillColor(255, 255, 255);
    doc.rect(margin + 14, y + 32, 210, 56, 'F');
    doc.setDrawColor(...LINE_RGB);
    doc.rect(margin + 14, y + 32, 210, 56, 'S');
    doc.setFont('times', 'italic');
    doc.setFontSize(22);
    doc.setTextColor(...INK_RGB);
    doc.text(submission.signedName, margin + 24, y + 68);
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...MUTED_RGB);
  doc.text(`Signed by: ${submission.signedName}`, margin + 14, y + 104);

  const rightX = margin + 248;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...MUTED_RGB);
  doc.text('TIMESTAMP', rightX, y + 44);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...INK_RGB);
  doc.text(formatTimestamp(submission.submittedAt, submission.submittedAtIso), rightX, y + 58);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...MUTED_RGB);
  doc.text('RECORD ID', rightX, y + 78);
  doc.setFont('courier', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...INK_RGB);
  doc.text(`${form.poNumber} · ${submission.id}`, rightX, y + 92);

  // Footer across pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...MUTED_RGB);
    doc.text(
      `SOIE SWA · Product Finalisation Record · PO ${form.poNumber}`,
      margin,
      pageHeight - 22,
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin, pageHeight - 22, {
      align: 'right',
    });
  }

  const safePo = (form.poNumber || 'form').replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeName = (submission.customerName || 'feedback').replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`SOIE_Finalisation_${safePo}_${safeName}.pdf`);
}

export function downloadSubmissionsCsv(
  form: ProductForm,
  submissions: FormSubmission[],
): void {
  const escapeCsv = (val: unknown) => {
    const str = String(val ?? '');
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const headers = [
    'Submitted At',
    'Form Title',
    'Customer Name',
    'Customer Email',
    'Style No.',
    'Description',
    'Approved for Launch',
    'Justification (Why Yes / Why No)',
    'No. of Colors to Launch',
    'Colors Selected',
    'Other Color (Specify)',
    'Remark',
    'Signed Name',
    'Submission ID',
  ];

  const rows: string[] = [];
  submissions.forEach((s) => {
    const submittedText = formatTimestamp(s.submittedAt, s.submittedAtIso);
    s.itemFeedback.forEach((item) => {
      const norm = normalizeDecision(item.decision);
      const isApproved = norm === 'yes';
      rows.push(
        [
          submittedText,
          form.title,
          s.customerName,
          s.customerEmail,
          item.styleNo || item.specTitle,
          item.description || '',
          formatDecisionShort(norm),
          item.justification || item.reason || '',
          isApproved ? (item.colorCount ?? '') : '',
          isApproved && Array.isArray(item.colors) ? item.colors.join(', ') : '',
          isApproved ? (item.otherColor || '') : '',
          item.remark || item.comment || '',
          s.signedName,
          s.id,
        ]
          .map(escapeCsv)
          .join(','),
      );
    });
  });

  const csvContent = [headers.map(escapeCsv).join(','), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeName = (form.title || 'feedback').replace(/[^a-zA-Z0-9_-]/g, '_');
  link.href = url;
  link.download = `SOIE_Feedback_${safeName}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
