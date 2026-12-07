import { DEFAULT_DESIGNER_MARGINS, DESIGNER_MM_TO_PX, DOCUMENT_DESIGNER_PAGE, clampDesignerElementToWorkArea, createDefaultDocumentDesignerTemplate, designerLayoutElement, getDesignerWorkArea, getDocumentDesignerState, normalizeDocumentDesignerElement, normalizeDocumentDesignerTemplate } from './designerLayout.js';
import { DEFAULT_RENTAL_AGREEMENT_TERMS, appendServiceCompletionDocumentBlocks, appendServiceReportDocumentContext, buildRentalEquipmentTableRows, buildServiceIntakeTableRows, formatServiceDeviceDisplayName, formatServiceWorkDescriptionValue, getDocumentEquipmentTableColumns, getDocumentTemplateLibrary, getDocumentTemplateTypeById, normalizeRentalAgreementTemplate, normalizeSharedDocumentTemplate, resolveDesignerEquipmentTableColumns, resolveDocumentTableRows } from './documentTemplates.js';
import { getRentalNumberingSettings } from './numbering.js';
import { applyTemplateVariables, buildRentalCostSummaryContent, buildRentalFinancialContext, compactTemplateMultilineText, formatAgreementDate, formatDocumentTableCell, getRentalAgreementTemplate, isRentalFreeType, mapClientToDocumentContext } from '../features/rentals/rentalAgreement.js';
import { getLocalIsoDate } from '../features/rentals/rentalHelpers.jsx';
import { buildRentalFinancialTotalsFromRental, getRentalBaseItems } from '../features/rentals/rentalMoney.js';
import { formatServiceMoney } from '../features/service/serviceHelpers.js';
import { getCompanyProfile } from '../features/settings/companyProfile.js';
import { formatCompanyAddress, formatCompanyContact, formatCompanyTaxData } from '../shared/companyFormatting.js';
import { escapeHtml, normalizeFileNamePart } from '../shared/exportTable.js';

export function getSavedDocumentTemplateByType(documentTypeId) {
  const typeDef = getDocumentTemplateTypeById(documentTypeId);
  const library = getDocumentTemplateLibrary();
  return normalizeSharedDocumentTemplate(library[documentTypeId], typeDef.defaultTemplate, documentTypeId);
}

export function enrichDocumentRenderContext(documentTypeId, context = {}, sharedTemplate = null) {
  const savedTemplate = sharedTemplate
    ? normalizeSharedDocumentTemplate(sharedTemplate, getDocumentTemplateTypeById(documentTypeId).defaultTemplate, documentTypeId)
    : getSavedDocumentTemplateByType(documentTypeId);
  const typeDef = getDocumentTemplateTypeById(documentTypeId);
  const resolvedFooter = resolveEnrichedDocumentFooter(context, savedTemplate);
  return {
    ...context,
    documentTypeId,
    documentTitle: savedTemplate.title || typeDef.label,
    terms: savedTemplate.termsText || context.terms || '',
    introText: savedTemplate.introText || context.introText || '',
    issuerText: savedTemplate.issuerText || context.issuerText || '',
    borrowerText: savedTemplate.borrowerText || context.borrowerText || '',
    footerText: resolvedFooter,
    documentFooter: resolvedFooter
  };
}

export function resolveEnrichedDocumentFooter(context = {}, savedTemplate = {}) {
  const fromCompany = String(context.documentFooter ?? '').trim();
  if (fromCompany) return fromCompany;
  const templateFooter = String(savedTemplate.footerText ?? '').trim();
  if (!templateFooter || templateFooter === '{{documentFooter}}') return '';
  const resolved = applyTemplateVariables(templateFooter, context).trim();
  if (!resolved || /\{\{[^{}]+\}\}/.test(resolved)) return '';
  return compactTemplateMultilineText(resolved);
}

export function resolveDocumentFooterForRender(context = {}, templateText = '') {
  const resolved = applyDesignerTokens(templateText, context).trim();
  if (!resolved || /\{\{[^{}]+\}\}/.test(resolved)) return '';
  return resolved;
}

export function getServiceCompletionSectionKind(element = {}) {
  const text = String(element.text ?? '');
  if (text.includes('{{serviceReportWorkBlock}}') || text.includes('{{serviceCompletionWorkBlock}}')) return 'content';
  if (text.includes('{{serviceCompletionFinalNoteBlock}}')) return 'content';
  if (text.includes('{{serviceCompletionConfirmation}}')) return 'confirmation';
  return 'info';
}

export function renderServiceCompletionDetailRows(body) {
  return String(body ?? '')
    .split('\n')
    .map((line) => String(line ?? '').trim())
    .filter(Boolean)
    .map((line) => {
      const colonIndex = line.indexOf(':');
      if (colonIndex < 0) {
        return `<div class="designer-doc-sc-row"><span class="designer-doc-sc-value">${escapeHtml(line)}</span></div>`;
      }
      const label = line.slice(0, colonIndex).trim();
      const value = line.slice(colonIndex + 1).trim() || '—';
      return `<div class="designer-doc-sc-row"><span class="designer-doc-sc-label">${escapeHtml(label)}:</span><span class="designer-doc-sc-value">${escapeHtml(value)}</span></div>`;
    })
    .join('');
}

export const SERVICE_DOCUMENT_TYPE_MAP = {
  acceptance: 'serviceIntake',
  release: 'serviceReport'
};

export const SERVICE_DOCUMENT_TITLES = {
  acceptance: 'Potwierdzenie przyjęcia do serwisu',
  release: 'Raport serwisowy'
};

export const SERVICE_DOCUMENT_FILE_PREFIX = {
  acceptance: 'Protokol_przyjecia',
  release: 'Raport_serwisowy'
};

export function buildServiceCompletionTableRows(context = {}) {
  return [];
}

export function isServiceCompletionDesignerTemplateValid(template = {}) {
  if (String(template.documentTypeId ?? '') !== 'serviceCompletion') return true;
  const elements = Array.isArray(template.elements) ? template.elements : [];
  const hasFlowBlocks = elements.some((element) => element.summaryRole === 'serviceCompletionFlow' && element.visible !== false);
  const hasTable = elements.some((element) => element.kind === 'table' && element.visible !== false);
  const hasLegacyWorkBlock = elements.some((element) => element.summaryRole === 'serviceWorkDescription' && element.visible !== false);
  return hasFlowBlocks && !hasTable && !hasLegacyWorkBlock;
}

export function resolveServiceCompletionDesignerTemplate(template = {}) {
  const normalized = normalizeDocumentDesignerTemplate(template, 'serviceCompletion');
  if (isServiceCompletionDesignerTemplateValid(normalized)) return normalized;
  const fresh = createDefaultDocumentDesignerTemplate(
    'serviceCompletion',
    normalized.name || 'Domyślny • Potwierdzenie zakończenia serwisu'
  );
  return {
    ...fresh,
    id: normalized.id,
    name: normalized.name,
    margins: normalized.margins ?? fresh.margins
  };
}

export function isServiceReportDesignerTemplateValid(template = {}) {
  if (String(template.documentTypeId ?? '') !== 'serviceReport') return true;
  const elements = Array.isArray(template.elements) ? template.elements : [];
  const hasEquipmentTable = elements.some((element) => element.kind === 'table' && element.visible !== false);
  const hasWorkBlock = elements.some((element) => element.visible !== false
    && element.summaryRole === 'serviceCompletionFlow'
    && String(element.text ?? '').includes('{{serviceReportWorkBlock}}'));
  const hasLegacyClutter = elements.some((element) => {
    if (element.visible === false) return false;
    const text = String(element.text ?? '');
    return text.includes('Typ zgłoszenia')
      || text.includes('Dane sprzętu:')
      || text.includes('Diagnoza:')
      || text.includes('Notatka końcowa')
      || text.includes('Priorytet:')
      || text.includes('Planowany termin')
      || text.includes('{{terms}}');
  });
  const hasClientTopRight = elements.some((element) => element.visible !== false
    && String(element.text ?? '').includes('{{clientName}}')
    && element.align === 'right'
    && Number(element.x) > 200);
  return hasEquipmentTable && hasWorkBlock && !hasLegacyClutter && hasClientTopRight;
}

export function resolveServiceReportDesignerTemplate(template = {}) {
  const normalized = normalizeDocumentDesignerTemplate(template, 'serviceReport');
  if (isServiceReportDesignerTemplateValid(normalized)) return normalized;
  const fresh = createDefaultDocumentDesignerTemplate(
    'serviceReport',
    normalized.name || 'Domyślny • Raport serwisowy'
  );
  return {
    ...fresh,
    id: normalized.id,
    name: normalized.name,
    margins: normalized.margins ?? fresh.margins
  };
}

export function getServiceDocumentDesignerTemplate(documentTypeId) {
  const designerState = getDocumentDesignerState();
  const templates = designerState.templates.filter((template) => template.documentTypeId === documentTypeId);
  if (documentTypeId === 'serviceReport' && !templates.length) {
    throw new Error('Brak szablonu Raport serwisowy w kreatorze dokumentów.');
  }
  const template = templates[0] ?? createDefaultDocumentDesignerTemplate(documentTypeId);
  if (documentTypeId === 'serviceCompletion') {
    return resolveServiceCompletionDesignerTemplate(template);
  }
  if (documentTypeId === 'serviceReport') {
    return resolveServiceReportDesignerTemplate(template);
  }
  return template;
}

export function ensureRentalAgreementPeriodClause(template) {
  if (template?.documentTypeId !== 'rentalAgreement') return template;
  const elements = Array.isArray(template.elements) ? template.elements : [];
  const visibleText = elements
    .filter((element) => element.visible !== false)
    .map((element) => String(element.text ?? ''))
    .join('\n');
  const hasPeriodText = visibleText.includes('{{rentalPeriodText}}');
  const hasBothDateFields = visibleText.includes('{{rentalIssueDate}}')
    && visibleText.includes('{{plannedReturnDate}}');
  if (hasPeriodText || hasBothDateFields) return template;

  const margins = template.margins ?? DEFAULT_DESIGNER_MARGINS;
  const area = getDesignerWorkArea(margins);
  const equipmentTable = elements
    .filter((element) => element.kind === 'table')
    .sort((left, right) => left.y - right.y)[0];
  const y = equipmentTable
    ? equipmentTable.y + equipmentTable.height + 12
    : Math.min(
      area.bottom - 42,
      Math.max(area.top, ...elements.map((element) => Number(element.y) + Number(element.height))) + 12
    );
  const periodElement = clampDesignerElementToWorkArea(
    normalizeDocumentDesignerElement(designerLayoutElement('rentalPeriod', {
      x: equipmentTable?.x ?? area.left,
      y,
      width: equipmentTable?.width ?? area.width,
      height: 42,
      fontSize: 10,
      fontWeight: 600,
      text: '{{rentalPeriodText}}'
    })),
    margins
  );
  return { ...template, elements: [...elements, periodElement] };
}

export function buildRentalAgreementDocumentContext(rental, company = getCompanyProfile()) {
  const client = rental?.clients ?? {};
  const items = getRentalBaseItems(rental);
  const issueDate = formatAgreementDate(rental?.start_date) || formatAgreementDate(getLocalIsoDate());
  const plannedReturnDate = formatAgreementDate(rental?.planned_return_date) || '—';
  const introCity = company.documentCity || company.city || '';
  return {
    ...mapClientToDocumentContext(client),
    ...buildRentalFinancialContext(rental),
    documentNumber: rental?.rental_number || '—',
    issueDate,
    rentalIssueDate: formatAgreementDate(rental?.start_date) || issueDate,
    plannedReturnDate,
    rentalPeriodText: `Sprzęt zostaje wypożyczony od ${formatAgreementDate(rental?.start_date) || issueDate} do ${plannedReturnDate}. Biorący zobowiązuje się zwrócić sprzęt najpóźniej w dniu ${plannedReturnDate}.`,
    actualReturnDate: formatAgreementDate(rental?.actual_return_date) || '',
    rentalNumber: rental?.rental_number || '—',
    status: rental?.status || '',
    companyName: company.legalName || company.name || 'FIXER WEB',
    companyAddress: formatCompanyAddress(company),
    companyTaxData: formatCompanyTaxData(company),
    companyContact: formatCompanyContact(company),
    operatorName: 'Operator',
    notes: rental?.notes || '',
    documentFooter: company.documentFooter || '',
    documentCityClause: introCity ? ` w ${introCity}` : '',
    documentTypeId: 'rentalAgreement',
    rental,
    rentalType: rental?.rental_type ?? '',
    rentalItems: items,
    equipmentRows: buildRentalEquipmentTableRows(items, getDocumentEquipmentTableColumns('rentalAgreement', rental))
  };
}

export function buildRentalAgreementDocumentHtml(rental, { preview = true, company = getCompanyProfile(), sharedTemplate = null } = {}) {
  const context = enrichDocumentRenderContext(
    'rentalAgreement',
    buildRentalAgreementDocumentContext(rental, company),
    sharedTemplate
  );
  const designerTemplate = ensureRentalAgreementPeriodClause(getServiceDocumentDesignerTemplate('rentalAgreement'));
  return renderDesignerDocumentHtml(designerTemplate, context, {
    preview,
    company,
    title: context.documentTitle || 'Umowa wypożyczenia sprzętu'
  });
}

export function buildServiceOrderDocumentHtml(order, type, { preview = true, client = null, company = getCompanyProfile() } = {}) {
  const documentTypeId = SERVICE_DOCUMENT_TYPE_MAP[type];
  const context = enrichDocumentRenderContext(
    documentTypeId,
    buildServiceOrderDocumentContext(order, type, client, company)
  );
  const designerTemplate = getServiceDocumentDesignerTemplate(documentTypeId);
  return renderDesignerDocumentHtml(designerTemplate, context, {
    preview,
    company,
    title: SERVICE_DOCUMENT_TITLES[type]
  });
}

export function buildServiceOrderDocumentContext(order, type, client = null, company = getCompanyProfile()) {
  const documentTypeId = SERVICE_DOCUMENT_TYPE_MAP[type];
  const resolvedClient = client ?? order.clients ?? null;
  const clientContext = resolvedClient
    ? mapClientToDocumentContext(resolvedClient)
    : { clientName: order.client_name || '—', clientAddress: '—', clientNip: '', clientDetails: order.client_name || '—', clientContact: '' };
  const deviceName = String(order.customer_device_name || order.equipment_name || order.equipment?.name || '').trim();
  const deviceDisplayName = formatServiceDeviceDisplayName(order);
  const deviceSerial = String(order.customer_device_serial || order.equipment?.serial || '').trim();
  const serviceWorkDescription = formatServiceWorkDescriptionValue(order.work_performed);
  const issueDate = formatAgreementDate(type === 'release' ? (order.completed_date || order.accepted_date) : order.accepted_date) || formatAgreementDate(getLocalIsoDate());
  const context = {
    ...clientContext,
    documentNumber: order.service_number || '—',
    issueDate,
    serviceNumber: order.service_number || '—',
    serviceStatus: order.status || '—',
    status: order.status || '—',
    companyName: company.legalName || company.name || 'FIXER WEB',
    companyAddress: formatCompanyAddress(company),
    companyTaxData: formatCompanyTaxData(company),
    companyContact: formatCompanyContact(company),
    operatorName: 'Operator',
    deviceName: deviceName || '—',
    deviceDisplayName: deviceDisplayName || '—',
    deviceSerialNumber: deviceSerial || '—',
    faultDescription: order.fault_description || '—',
    diagnosis: order.diagnosis || '—',
    serviceWorkPerformed: serviceWorkDescription,
    serviceWorkDescription,
    repairDescription: type === 'release' ? serviceWorkDescription : (order.work_performed || order.diagnosis || '—'),
    serviceCost: formatServiceMoney(order.total_cost),
    notes: order.notes || '',
    documentFooter: company.documentFooter || '',
    documentTypeId
  };
  if (documentTypeId === 'serviceIntake') {
    context.equipmentRows = buildServiceIntakeTableRows(context);
  } else if (documentTypeId === 'serviceCompletion') {
    appendServiceCompletionDocumentBlocks(context, order, clientContext);
  } else if (documentTypeId === 'serviceReport') {
    appendServiceReportDocumentContext(context, order, clientContext);
  }
  return context;
}

export function buildServiceDocumentFileName(order, type) {
  const prefix = SERVICE_DOCUMENT_FILE_PREFIX[type] || 'Dokument_serwisowy';
  return `${prefix}_${normalizeFileNamePart(order.service_number || 'SER')}.pdf`;
}

export function prepareServiceDocumentPrintHtml(html, fileName = 'dokument.pdf') {
  const safeTitle = String(fileName).replace(/\.pdf$/i, '');
  if (/<title>[^<]*<\/title>/i.test(html)) {
    return html.replace(/<title>[^<]*<\/title>/i, `<title>${escapeHtml(safeTitle)}</title>`);
  }
  return html.replace(/<head[^>]*>/i, (match) => `${match}<title>${escapeHtml(safeTitle)}</title>`);
}

export function applyDesignerTokens(value, context = {}) {
  let output = String(value ?? '');
  for (let pass = 0; pass < 3; pass += 1) {
    const next = compactTemplateMultilineText(applyTemplateVariables(output, context));
    if (next === output) break;
    output = next;
  }
  return output;
}

export function getDesignerMarginPaddingPx(margins = DEFAULT_DESIGNER_MARGINS) {
  return {
    top: Math.round(Number(margins.top ?? DEFAULT_DESIGNER_MARGINS.top) * DESIGNER_MM_TO_PX),
    right: Math.round(Number(margins.right ?? DEFAULT_DESIGNER_MARGINS.right) * DESIGNER_MM_TO_PX),
    bottom: Math.round(Number(margins.bottom ?? DEFAULT_DESIGNER_MARGINS.bottom) * DESIGNER_MM_TO_PX),
    left: Math.round(Number(margins.left ?? DEFAULT_DESIGNER_MARGINS.left) * DESIGNER_MM_TO_PX)
  };
}

export function splitDesignerElementsForFlowLayout(elements = [], documentTypeId = '') {
  const visible = elements.filter((element) => element.visible !== false);
  const isServiceCompletion = documentTypeId === 'serviceCompletion';
  const isServiceReport = documentTypeId === 'serviceReport';
  const tables = isServiceCompletion
    ? []
    : visible
      .filter((element) => element.kind === 'table')
      .sort((left, right) => left.y - right.y || left.x - right.x);
  const completionFlowBlocks = visible
    .filter((element) => element.summaryRole === 'serviceCompletionFlow')
    .sort((left, right) => left.y - right.y || left.x - right.x);
  const legacySummaryBlocks = visible.filter((element) => element.summaryRole === 'serviceWorkDescription');
  const flowBlocks = completionFlowBlocks.length ? completionFlowBlocks : legacySummaryBlocks;

  if (isServiceCompletion || isServiceReport || (!tables.length && flowBlocks.length)) {
    const flowIds = new Set(flowBlocks.map((element) => element.id));
    const afterElements = visible.filter((element) => element.kind === 'signature' || element.libraryId === 'footer');
    const afterIds = new Set(afterElements.map((element) => element.id));
    const skipTableIds = isServiceCompletion
      ? new Set(visible.filter((element) => element.kind === 'table').map((element) => element.id))
      : isServiceReport
        ? new Set(tables.map((element) => element.id))
        : new Set();
    const before = visible.filter((element) => !flowIds.has(element.id) && !afterIds.has(element.id) && !skipTableIds.has(element.id));
    return {
      before,
      tables: isServiceReport ? tables : [],
      after: afterElements,
      anchorTable: null,
      anchorBottom: 0,
      summaryBlocks: flowBlocks
    };
  }

  if (!tables.length) {
    return { before: visible, tables: [], after: [], anchorTable: null, anchorBottom: 0, summaryBlocks: [] };
  }
  const anchorTable = tables[0];
  const tableIds = new Set(tables.map((table) => table.id));
  const summaryBlocks = visible.filter((element) => element.summaryRole === 'serviceWorkDescription' || element.summaryRole === 'serviceCompletionFlow');
  const summaryIds = new Set(summaryBlocks.map((element) => element.id));
  const anchorBottom = anchorTable.y + anchorTable.height;
  const before = visible.filter((element) => !tableIds.has(element.id) && !summaryIds.has(element.id) && (element.y + element.height <= anchorTable.y + 2));
  const after = visible.filter((element) => !tableIds.has(element.id) && !summaryIds.has(element.id) && !(element.y + element.height <= anchorTable.y + 2));
  return { before, tables, after, anchorTable, anchorBottom, summaryBlocks };
}

export function buildDesignerEquipmentTableChunkMarkup(safeColumns, rows = [], { showEmptyMessage = true } = {}) {
  const header = safeColumns.map((column) => `<th style="padding:3px 5px;text-align:left;border-bottom:1px solid #c0c8d4;background:#1e3a5f;color:#fff;font-size:8px;font-weight:700;">${escapeHtml(column.label)}</th>`).join('');
  const body = rows.map((row) => `<tr class="designer-doc-table-row">${safeColumns.map((column) => `<td style="padding:3px 5px;border-bottom:1px solid #e2e8f0;font-size:8.5px;color:#111;vertical-align:top;word-break:break-word;">${escapeHtml(formatDocumentTableCell(row[column.key]))}</td>`).join('')}</tr>`).join('');
  const emptyRow = showEmptyMessage
    ? `<tr class="designer-doc-table-row"><td colspan="${safeColumns.length}" style="padding:6px 5px;font-size:8.5px;color:#64748b;">Brak pozycji sprzętu.</td></tr>`
    : '';
  return `<table class="designer-doc-equipment-table" style="width:100%;border-collapse:collapse;table-layout:fixed;"><colgroup>${safeColumns.map((column) => `<col style="width:${column.width}px;">`).join('')}</colgroup><thead><tr>${header}</tr></thead><tbody>${body || emptyRow}</tbody></table>`;
}

export function buildDesignerEquipmentTableMarkup(element, context = {}) {
  const sourceRows = resolveDocumentTableRows(context, context.documentTypeId);
  const safeColumns = resolveDesignerEquipmentTableColumns(element, context.documentTypeId, context);
  const showEmptyMessage = context.documentTypeId !== 'serviceReport';
  return buildDesignerEquipmentTableChunkMarkup(safeColumns, sourceRows, { showEmptyMessage });
}

export const DESIGNER_PRINT_TABLE_HEADER_HEIGHT = 24;
export const DESIGNER_PRINT_TABLE_ROW_HEIGHT = 17;
export const DESIGNER_PRINT_BLOCK_GAP = 8;

export function estimateDesignerFlowBlockHeight(element, context = {}, company = getCompanyProfile(), contentWidth = DOCUMENT_DESIGNER_PAGE.width) {
  if (context.documentTypeId === 'rentalAgreement' && element.kind === 'line') return 1;
  if (element.kind === 'line') return Math.max(1, element.height);
  if (element.kind === 'signature') return Math.max(70, element.height);
  if (context.documentTypeId === 'rentalAgreement' && element.libraryId === 'rentalPeriod') return 54;
  if (context.documentTypeId === 'rentalAgreement' && (element.libraryId === 'terms' || String(element.text ?? '').includes('{{terms}}'))) {
    const termCount = getRentalAgreementTerms(element, context).length;
    return 28 + Math.max(1, Math.ceil(termCount / (termCount >= 6 ? 2 : 1))) * 14;
  }
  if (element.kind === 'costSummary' || element.libraryId === 'rentalCostSummary') return 118;
  if (element.libraryId === 'footer') {
    const footerText = resolveDocumentFooterForRender(context, element.text);
    return footerText ? Math.max(20, element.height) : 0;
  }
  const rawText = String(element.text ?? '').trim();
  if (rawText === '{{rentalCostSummary}}' && context.rentalCostSummaryHtml) return 118;
  const text = applyDesignerTokens(element.text, context).trim();
  if (!text) return 0;
  if (element.summaryRole === 'serviceCompletionFlow') {
    const kind = getServiceCompletionSectionKind(element);
    if (kind === 'confirmation') return 34;
    const body = text.split('\n').slice(1).join('\n');
    const isContent = kind === 'content';
    const titleHeight = 26;
    const fontSize = isContent ? 10.5 : 10;
    const lineHeight = fontSize * 1.48;
    const innerWidth = contentWidth - (isContent ? 24 : 0);
    const charsPerLine = Math.max(24, Math.floor(innerWidth / 5.2));
    if (kind === 'info') {
      const rowCount = body.split('\n').filter((line) => String(line).trim()).length;
      return Math.max(Number(element.height) || 0, titleHeight + rowCount * 16 + 8);
    }
    const bodyLines = body.split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil(String(line).length / charsPerLine)), 0);
    return Math.max(Number(element.height) || 0, titleHeight + Math.ceil(bodyLines * lineHeight) + 28);
  }
  const fontSize = Number(element.fontSize) || 10;
  const lineHeight = fontSize * 1.35;
  const charsPerLine = Math.max(24, Math.floor(contentWidth / Math.max(4.5, fontSize * 0.52)));
  const lines = String(text).split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil(String(line).length / charsPerLine)), 0);
  return Math.max(Number(element.height) || 0, Math.ceil(lines * lineHeight) + 6);
}

export function sortDesignerAfterElements(elements = []) {
  const priority = (element) => {
    if (element.libraryId === 'rentalPeriod') return 5;
    if (element.libraryId === 'terms' || String(element.text ?? '').includes('{{terms}}')) return 10;
    if (element.kind === 'costSummary' || element.libraryId === 'rentalCostSummary') return 20;
    if (element.kind === 'signature') return 30;
    if (element.libraryId === 'footer') return 50;
    return 25;
  };
  return [...elements].sort((left, right) => priority(left) - priority(right) || left.y - right.y || left.x - right.x);
}

export function paginateDesignerTableRows(rows, firstPageCapacity, nextPageCapacity) {
  if (!rows.length) return [[]];
  const chunks = [];
  let index = 0;
  let capacity = Math.max(DESIGNER_PRINT_TABLE_ROW_HEIGHT, firstPageCapacity - DESIGNER_PRINT_TABLE_HEADER_HEIGHT);
  let chunk = [];
  while (index < rows.length) {
    if (chunk.length && capacity < DESIGNER_PRINT_TABLE_ROW_HEIGHT) {
      chunks.push(chunk);
      chunk = [];
      capacity = Math.max(DESIGNER_PRINT_TABLE_ROW_HEIGHT, nextPageCapacity - DESIGNER_PRINT_TABLE_HEADER_HEIGHT);
      continue;
    }
    chunk.push(rows[index]);
    capacity -= DESIGNER_PRINT_TABLE_ROW_HEIGHT;
    index += 1;
  }
  if (chunk.length) chunks.push(chunk);
  return chunks.length ? chunks : [[]];
}

export function renderDesignerTableChunkHtml(safeColumns, rows, marginLeft, width, { showEmptyMessage = true } = {}) {
  return `<div class="designer-doc-table-chunk" style="margin-left:${marginLeft}px;width:${width}px;max-width:100%;"><div class="designer-doc-table-flow-inner">${buildDesignerEquipmentTableChunkMarkup(safeColumns, rows, { showEmptyMessage })}</div></div>`;
}

export function buildRentalPeriodMarkup(context = {}) {
  const issueDate = String(context.rentalIssueDate || context.issueDate || '—');
  const returnDate = String(context.plannedReturnDate || '—');
  return `<section style="border:1px solid #c0c8d4;background:#fff;padding:6px 10px;color:#0f1e35;"><div style="font-size:7.5px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#1e3a5f;margin-bottom:4px;">Okres wypożyczenia</div><div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;font-size:9.5px;line-height:1.3;"><div>Data wydania: <strong>${escapeHtml(issueDate)}</strong></div><div>Termin zwrotu: <strong>${escapeHtml(returnDate)}</strong></div></div></section>`;
}

export function getRentalAgreementTerms(element, context = {}) {
  return applyDesignerTokens(element?.text, context)
    .split('\n')
    .map((line) => line.trim().replace(/^[-*]\s*/, ''))
    .filter(Boolean);
}

export function buildRentalAgreementTermsMarkup(element, context = {}) {
  const terms = getRentalAgreementTerms(element, context);
  const columnCount = terms.length >= 6 ? 2 : 1;
  const items = terms.map((term) => `<li style="margin:0 0 3px;break-inside:avoid;page-break-inside:avoid;">${escapeHtml(term)}</li>`).join('');
  return `<section style="color:#111827;"><div style="font-size:8px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#1e3a5f;margin-bottom:5px;padding-bottom:4px;border-bottom:1px solid #c8d4e0;">Warunki umowy</div><ol style="columns:${columnCount};column-gap:22px;margin:0;padding-left:17px;font-size:8.5px;line-height:1.3;">${items}</ol></section>`;
}

export function renderDocumentDesignerElementAbsoluteHtml(element, context = {}, company = getCompanyProfile(), origin = { x: 0, y: 0 }) {
  if (element.visible === false) return '';
  const commonStyle = `position:absolute;left:${element.x - origin.x}px;top:${element.y - origin.y}px;width:${element.width}px;height:${element.height}px;overflow:visible;`;
  const textStyle = `font-size:${element.fontSize}px;font-weight:${element.fontWeight};color:${escapeHtml(element.color)};text-align:${element.align};white-space:pre-wrap;line-height:1.35;word-break:break-word;overflow-wrap:anywhere;`;
  if (element.kind === 'logo') {
    const logoSource = String(element.logoDataUrl ?? '').trim() || (company?.showLogoOnDocuments !== false ? company?.logoDataUrl : '');
    const logo = logoSource
      ? `<img src="${escapeHtml(logoSource)}" style="width:100%;height:100%;object-fit:contain;"/>`
      : `<div style="width:100%;height:100%;display:grid;place-items:center;background:#eef2ff;border:1px dashed #94a3b8;color:#475569;font-size:12px;font-weight:700;">LOGO</div>`;
    return `<div style="${commonStyle}">${logo}</div>`;
  }
  if (element.kind === 'line') {
    const thickness = Math.max(1, element.height);
    return `<div style="${commonStyle}height:${thickness}px;background:${escapeHtml(element.color)};"></div>`;
  }
  if (element.kind === 'signature') {
    const label = applyDesignerTokens(element.text || 'Podpis', context);
    return `<div style="${commonStyle}${textStyle}display:flex;flex-direction:column;justify-content:flex-end;"><div style="font-size:${Math.max(9, element.fontSize)}px;font-weight:${element.fontWeight};margin-bottom:30px;">${escapeHtml(label)}</div><div style="border-top:1px dotted #64748b;padding-top:4px;font-size:9px;color:#64748b;text-align:center;">miejscowość, data i podpis</div></div>`;
  }
  if (element.kind === 'table') {
    if (['serviceReport', 'serviceCompletion'].includes(String(context.documentTypeId ?? ''))) return '';
    const minHeight = Math.max(40, element.height);
    return `<div style="${commonStyle}min-height:${minHeight}px;height:auto;border:1px solid #c0c8d4;background:#fff;overflow:visible;">${buildDesignerEquipmentTableMarkup(element, context)}</div>`;
  }
  if (context.documentTypeId === 'rentalAgreement' && element.libraryId === 'rentalPeriod') {
    return `<div style="${commonStyle}height:auto;overflow:visible;">${buildRentalPeriodMarkup(context)}</div>`;
  }
  if (element.kind === 'costSummary' || element.libraryId === 'rentalCostSummary') {
    const summaryHtml = context.rentalCostSummaryHtml
      || buildRentalCostSummaryContent(
        buildRentalFinancialTotalsFromRental(context.rental ?? {
          rental_type: context.rentalType,
          vat_rate: context.rentalVatRate,
          total_deposit: context.rentalDeposit,
          rental_items: context.rentalItems
        }),
        isRentalFreeType(context.rental?.rental_type ?? context.rentalType),
        getRentalNumberingSettings()?.currency || 'zł'
      ).html;
    return `<div style="${commonStyle}height:auto;overflow:visible;">${summaryHtml}</div>`;
  }
  const rawText = String(element.text ?? '').trim();
  if (rawText === '{{rentalCostSummary}}' && context.rentalCostSummaryHtml) {
    return `<div style="${commonStyle}height:auto;overflow:visible;">${context.rentalCostSummaryHtml}</div>`;
  }
  if (element.libraryId === 'footer') {
    const footerText = resolveDocumentFooterForRender(context, element.text);
    if (!footerText) return '';
    return `<div style="${commonStyle}${textStyle}height:auto;overflow:visible;">${escapeHtml(footerText).replace(/\n/g, '<br/>')}</div>`;
  }
  const text = applyDesignerTokens(element.text, context);
  return `<div style="${commonStyle}${textStyle}height:auto;overflow:visible;">${escapeHtml(text).replace(/\n/g, '<br/>')}</div>`;
}

export function getServiceCompletionSectionGap(sectionKind, isFirst = false) {
  if (isFirst) return 4;
  if (sectionKind === 'confirmation') return 20;
  if (sectionKind === 'content') return 16;
  return 14;
}

export function renderServiceCompletionSignatureFlowHtml(element, context, { marginTop = 0, marginLeft = 0, contentWidth = 240 } = {}) {
  const label = applyDesignerTokens(element.text || 'Podpis', context);
  return `<div class="designer-doc-flow-block designer-doc-sc-signature" style="margin-top:${marginTop}px;margin-left:${marginLeft}px;flex:1 1 0;min-width:0;max-width:${contentWidth}px;"><span class="designer-doc-sc-sig-label">${escapeHtml(label)}</span><div class="designer-doc-sc-sig-line">miejscowość, data i podpis</div></div>`;
}

export function renderServiceCompletionFlowBlockHtml(element, context, { marginTop = 0, marginLeft = 0, contentWidth = DOCUMENT_DESIGNER_PAGE.width } = {}) {
  const raw = applyDesignerTokens(element.text, context).trim();
  if (!raw) return '';
  const wrapStyle = `margin-top:${marginTop}px;margin-left:${marginLeft}px;width:${contentWidth}px;max-width:100%;`;
  const sectionKind = getServiceCompletionSectionKind(element);
  if (sectionKind === 'confirmation') {
    return `<div class="designer-doc-flow-block designer-doc-sc-confirmation" style="${wrapStyle}">${escapeHtml(raw)}</div>`;
  }
  const lines = raw.split('\n');
  const title = lines[0] ?? '';
  const body = lines.slice(1).join('\n').trim();
  if (sectionKind === 'content') {
    const bodyHtml = body
      ? `<div class="designer-doc-sc-content-body">${escapeHtml(body).replace(/\n/g, '<br/>')}</div>`
      : '';
    return `<div class="designer-doc-flow-block designer-doc-sc-highlight" style="${wrapStyle}"><div class="designer-doc-sc-heading">${escapeHtml(title)}</div>${bodyHtml}</div>`;
  }
  const bodyHtml = body ? `<div class="designer-doc-sc-info-body">${renderServiceCompletionDetailRows(body)}</div>` : '';
  return `<div class="designer-doc-flow-block designer-doc-sc-info" style="${wrapStyle}"><div class="designer-doc-sc-heading">${escapeHtml(title)}</div>${bodyHtml}</div>`;
}

export function renderDocumentDesignerElementFlowHtml(element, context = {}, company = getCompanyProfile(), { marginTop = 0, marginLeft = 0, contentWidth = DOCUMENT_DESIGNER_PAGE.width } = {}) {
  if (element.visible === false) return '';
  const isFullWidthRentalTerms = context.documentTypeId === 'rentalAgreement'
    && (element.libraryId === 'terms' || String(element.text ?? '').includes('{{terms}}'));
  const width = isFullWidthRentalTerms ? contentWidth : Math.min(element.width, contentWidth);
  const resolvedMarginLeft = isFullWidthRentalTerms ? 0 : marginLeft;
  const wrapStyle = `margin-top:${marginTop}px;margin-left:${resolvedMarginLeft}px;width:${width}px;max-width:100%;`;
  const textStyle = `font-size:${element.fontSize}px;font-weight:${element.fontWeight};color:${escapeHtml(element.color)};text-align:${element.align};white-space:pre-wrap;line-height:1.35;word-break:break-word;overflow-wrap:anywhere;`;
  if (element.kind === 'line') {
    const thickness = context.documentTypeId === 'rentalAgreement' ? 1 : Math.max(1, element.height);
    return `<div class="designer-doc-flow-block" style="${wrapStyle}"><div style="width:100%;height:${thickness}px;background:${escapeHtml(element.color)};"></div></div>`;
  }
  if (element.kind === 'signature') {
    const label = applyDesignerTokens(element.text || 'Podpis', context);
    return `<div class="designer-doc-flow-block designer-doc-flow-signature" style="${wrapStyle}${textStyle}"><div style="font-size:${Math.max(10, element.fontSize)}px;font-weight:800;margin-bottom:40px;color:#0f1e35;">${escapeHtml(label)}</div><div style="border-top:1.2px dotted #8090a8;padding-top:5px;font-size:8.5px;color:#666;text-align:center;">miejscowość, data i podpis</div></div>`;
  }
  if (context.documentTypeId === 'rentalAgreement' && element.libraryId === 'rentalPeriod') {
    return `<div class="designer-doc-flow-block" style="${wrapStyle}">${buildRentalPeriodMarkup(context)}</div>`;
  }
  if (context.documentTypeId === 'rentalAgreement' && (element.libraryId === 'terms' || String(element.text ?? '').includes('{{terms}}'))) {
    return `<div class="designer-doc-flow-block" style="${wrapStyle}">${buildRentalAgreementTermsMarkup(element, context)}</div>`;
  }
  if (element.kind === 'costSummary' || element.libraryId === 'rentalCostSummary') {
    const summaryHtml = context.rentalCostSummaryHtml
      || buildRentalCostSummaryContent(
        buildRentalFinancialTotalsFromRental(context.rental ?? {
          rental_type: context.rentalType,
          vat_rate: context.rentalVatRate,
          total_deposit: context.rentalDeposit,
          rental_items: context.rentalItems
        }),
        isRentalFreeType(context.rental?.rental_type ?? context.rentalType),
        getRentalNumberingSettings()?.currency || 'zł'
      ).html;
    return `<div class="designer-doc-flow-block" style="${wrapStyle}">${summaryHtml}</div>`;
  }
  const rawText = String(element.text ?? '').trim();
  if (rawText === '{{rentalCostSummary}}' && context.rentalCostSummaryHtml) {
    return `<div class="designer-doc-flow-block" style="${wrapStyle}">${context.rentalCostSummaryHtml}</div>`;
  }
  if (element.libraryId === 'footer') {
    const footerText = resolveDocumentFooterForRender(context, element.text);
    if (!footerText) return '';
    return `<div class="designer-doc-flow-block designer-doc-sc-footer" style="${wrapStyle}${textStyle}">${escapeHtml(footerText).replace(/\n/g, '<br/>')}</div>`;
  }
  const text = applyDesignerTokens(element.text, context);
  return `<div class="designer-doc-flow-block" style="${wrapStyle}${textStyle}">${escapeHtml(text).replace(/\n/g, '<br/>')}</div>`;
}

export function renderDocumentDesignerPaginatedHtml(template, context = {}, company = getCompanyProfile()) {
  const normalized = normalizeDocumentDesignerTemplate(template, template?.documentTypeId);
  const documentTypeId = String(context.documentTypeId ?? normalized.documentTypeId ?? '');
  const layoutTemplate = documentTypeId === 'serviceCompletion'
    ? resolveServiceCompletionDesignerTemplate(normalized)
    : documentTypeId === 'serviceReport'
      ? resolveServiceReportDesignerTemplate(normalized)
      : normalized;
  const margins = layoutTemplate.margins ?? DEFAULT_DESIGNER_MARGINS;
  const padding = getDesignerMarginPaddingPx(margins);
  const origin = { x: padding.left, y: padding.top };
  const contentWidth = DOCUMENT_DESIGNER_PAGE.width - padding.left - padding.right;
  const pageBottom = DOCUMENT_DESIGNER_PAGE.height - padding.bottom;
  const { before, tables, after, anchorTable, summaryBlocks = [] } = splitDesignerElementsForFlowLayout(layoutTemplate.elements, documentTypeId);
  const beforeBottom = before.length
    ? Math.max(...before.map((element) => Number(element.y) + Number(element.height)))
    : padding.top;
  const headerHeight = anchorTable
    ? Math.max(anchorTable.y - padding.top, 0)
    : Math.max(beforeBottom - padding.top, 0);
  const headerHtml = before.map((element) => renderDocumentDesignerElementAbsoluteHtml(element, context, company, origin)).join('');
  const firstPageBodyTop = anchorTable ? anchorTable.y : beforeBottom + 4;
  const firstPageAvailable = DOCUMENT_DESIGNER_PAGE.height - padding.bottom - firstPageBodyTop;
  const nextPageAvailable = DOCUMENT_DESIGNER_PAGE.height - padding.top - padding.bottom;
  const isServiceCompletionDoc = context.documentTypeId === 'serviceCompletion';
  const isServiceReportDoc = context.documentTypeId === 'serviceReport';
  const isRentalAgreementDoc = context.documentTypeId === 'rentalAgreement';

  const pageDrafts = [];
  let currentParts = [];
  let cursorY = firstPageBodyTop;
  let pageHasHeader = true;

  const pushPage = () => {
    if (currentParts.length > 0 || (pageHasHeader && pageDrafts.length === 0)) {
      pageDrafts.push({ parts: currentParts, includeHeader: pageHasHeader });
    }
    currentParts = [];
    cursorY = padding.top;
    pageHasHeader = false;
  };

  const ensureSpace = (height) => {
    if (cursorY + height > pageBottom) {
      pushPage();
    }
  };

  const completionSummaryElements = summaryBlocks;

  const renderSummaryFlowBlocks = () => {
    let heightUsed = 0;
    let serviceSectionIndex = 0;
    completionSummaryElements.forEach((element) => {
      const raw = applyDesignerTokens(element.text, context).trim();
      if (!raw) return;
      const sectionKind = getServiceCompletionSectionKind(element);
      const marginTop = element.summaryRole === 'serviceCompletionFlow'
        ? getServiceCompletionSectionGap(sectionKind, serviceSectionIndex === 0)
        : 0;
      const blockHeight = estimateDesignerFlowBlockHeight(element, context, company, contentWidth);
      const marginLeft = Math.max(0, Number(element.x ?? padding.left) - padding.left);
      const width = Math.min(Number(element.width) || contentWidth, contentWidth);
      ensureSpace(marginTop + blockHeight);
      currentParts.push(
        element.summaryRole === 'serviceCompletionFlow'
          ? renderServiceCompletionFlowBlockHtml(element, context, { marginTop, marginLeft, contentWidth: width })
          : renderDocumentDesignerElementFlowHtml(element, context, company, { marginTop, marginLeft, contentWidth: width })
      );
      heightUsed += marginTop + blockHeight + DESIGNER_PRINT_BLOCK_GAP;
      cursorY += marginTop + blockHeight + DESIGNER_PRINT_BLOCK_GAP;
      if (element.summaryRole === 'serviceCompletionFlow') serviceSectionIndex += 1;
    });
    return heightUsed;
  };

  const renderTableFlowBlocks = (availableFirstPage) => {
    const showEmptyMessage = context.documentTypeId !== 'serviceReport';
    tables.forEach((element) => {
      const sourceRows = resolveDocumentTableRows(context, context.documentTypeId);
      const safeColumns = resolveDesignerEquipmentTableColumns(element, context.documentTypeId, context);
      const marginLeft = Math.max(0, element.x - padding.left);
      const width = Math.min(element.width, contentWidth);
      const rowChunks = paginateDesignerTableRows(sourceRows, availableFirstPage, nextPageAvailable);
      rowChunks.forEach((chunk, chunkIndex) => {
        const chunkHeight = DESIGNER_PRINT_TABLE_HEADER_HEIGHT + (chunk.length || (showEmptyMessage ? 1 : 0)) * DESIGNER_PRINT_TABLE_ROW_HEIGHT;
        const tableMarginTop = chunkIndex === 0 && isServiceReportDoc
          ? Math.max(0, Number(element.y) - beforeBottom)
          : 0;
        if (chunkIndex > 0) pushPage();
        else ensureSpace(tableMarginTop + chunkHeight);
        const tableHtml = renderDesignerTableChunkHtml(safeColumns, chunk, marginLeft, width, { showEmptyMessage });
        currentParts.push(tableMarginTop > 0
          ? `<div class="designer-doc-table-chunk-wrap" style="margin-top:${tableMarginTop}px">${tableHtml}</div>`
          : tableHtml);
        cursorY = chunkIndex === 0 && pageDrafts.length === 0 && pageHasHeader
          ? firstPageBodyTop + tableMarginTop + chunkHeight + DESIGNER_PRINT_BLOCK_GAP
          : padding.top + tableMarginTop + chunkHeight + DESIGNER_PRINT_BLOCK_GAP;
      });
    });
  };

  if (isServiceReportDoc) {
    renderTableFlowBlocks(firstPageAvailable);
    renderSummaryFlowBlocks();
  } else {
    const summaryHeightUsed = renderSummaryFlowBlocks();
    const adjustedFirstPageAvailable = completionSummaryElements.length
      ? Math.max(DESIGNER_PRINT_TABLE_HEADER_HEIGHT + DESIGNER_PRINT_TABLE_ROW_HEIGHT, firstPageAvailable - summaryHeightUsed)
      : firstPageAvailable;
    renderTableFlowBlocks(adjustedFirstPageAvailable);
  }

  const sortedAfter = sortDesignerAfterElements(after);
  const renderedSignatureY = new Set();
  sortedAfter.forEach((element) => {
    if (element.kind === 'signature') {
      if (renderedSignatureY.has(element.y)) return;
      const pair = sortedAfter.filter((item) => item.kind === 'signature' && item.y === element.y);
      renderedSignatureY.add(element.y);
      const blockHeight = Math.max(...pair.map((item) => estimateDesignerFlowBlockHeight(item, context, company, contentWidth)));
      let marginTop = isServiceCompletionDoc
        ? 24
        : isRentalAgreementDoc
          ? 16
          : Math.max(0, Math.max(padding.top, Number(element.y) || padding.top) - cursorY);
      ensureSpace(marginTop + blockHeight);
      if (cursorY + marginTop + blockHeight > pageBottom) {
        pushPage();
        marginTop = isServiceCompletionDoc
          ? 24
          : isRentalAgreementDoc
            ? 16
            : Math.max(0, Math.max(padding.top, Number(element.y) || padding.top) - cursorY);
        ensureSpace(marginTop + blockHeight);
      }
      currentParts.push(`<div class="designer-doc-flow-signatures-row${isServiceCompletionDoc ? ' designer-doc-sc-signatures' : ''}"${isServiceCompletionDoc ? ` style="margin-top:${marginTop}px;"` : ''}>${pair.map((item) => (
        isServiceCompletionDoc
          ? renderServiceCompletionSignatureFlowHtml(item, context, {
            marginTop: 0,
            marginLeft: Math.max(0, item.x - padding.left),
            contentWidth: Math.min(item.width, contentWidth)
          })
          : renderDocumentDesignerElementFlowHtml(item, context, company, {
            marginTop,
            marginLeft: Math.max(0, item.x - padding.left),
            contentWidth: Math.min(item.width, contentWidth)
          })
      )).join('')}</div>`);
      cursorY += marginTop + blockHeight + DESIGNER_PRINT_BLOCK_GAP;
      return;
    }
    const blockHeight = estimateDesignerFlowBlockHeight(element, context, company, contentWidth);
    if (!blockHeight) return;
    let marginTop = isServiceCompletionDoc
      ? 12
      : isRentalAgreementDoc
        ? (element.libraryId === 'footer' ? 8 : 10)
        : Math.max(0, Math.max(padding.top, Number(element.y) || padding.top) - cursorY);
    ensureSpace(marginTop + blockHeight);
    if (cursorY + marginTop + blockHeight > pageBottom) {
      pushPage();
      marginTop = isServiceCompletionDoc
        ? 12
        : isRentalAgreementDoc
          ? (element.libraryId === 'footer' ? 8 : 10)
          : Math.max(0, Math.max(padding.top, Number(element.y) || padding.top) - cursorY);
      ensureSpace(marginTop + blockHeight);
    }
    currentParts.push(renderDocumentDesignerElementFlowHtml(element, context, company, {
      marginTop,
      marginLeft: Math.max(0, element.x - padding.left),
      contentWidth: Math.min(element.width, contentWidth)
    }));
    cursorY += marginTop + blockHeight + DESIGNER_PRINT_BLOCK_GAP;
  });

  pageDrafts.push({ parts: currentParts, includeHeader: pageHasHeader });
  const totalPages = pageDrafts.length;
  const marginCss = `${margins.top}mm ${margins.right}mm ${margins.bottom}mm ${margins.left}mm`;
  return pageDrafts.map((page, pageIndex) => {
    const headerRegion = pageIndex === 0 && page.includeHeader && headerHtml
      ? `<div class="designer-doc-header-region" style="position:relative;min-height:${headerHeight}px;width:100%;">${headerHtml}</div>`
      : '';
    const pageNumber = totalPages > 1 ? `<div class="designer-doc-page-number">Strona ${pageIndex + 1} / ${totalPages}</div>` : '';
    return `<div class="designer-doc-print-page" style="padding:${marginCss};">${headerRegion}<div class="designer-doc-page-body">${page.parts.join('')}</div>${pageNumber}</div>`;
  }).join('');
}

export function renderDocumentDesignerFlowLayoutHtml(template, context = {}, company = getCompanyProfile()) {
  return renderDocumentDesignerPaginatedHtml(template, context, company);
}

export function renderDocumentDesignerElementHtml(element, context = {}, company = getCompanyProfile()) {
  return renderDocumentDesignerElementAbsoluteHtml(element, context, company);
}

export function createDesignerDocumentLayoutCss() {
  return `@page{size:A4 portrait;margin:0}*{box-sizing:border-box}html,body{margin:0;padding:0;background:#fff;color:#111;font-family:Arial,Helvetica,sans-serif}body.designer-doc-body{display:flex;flex-direction:column;align-items:center;gap:16px;min-height:100vh;padding:16px 0;background:#e2e8f0}.designer-doc-print-page{position:relative;width:210mm;height:297mm;background:#fff;box-shadow:0 0 0 1px #cbd5e1;box-sizing:border-box;overflow:hidden;page-break-after:always;break-after:page}.designer-doc-print-page:last-child{page-break-after:auto;break-after:auto}.designer-doc-header-region{position:relative;width:100%}.designer-doc-page-body{width:100%}.designer-doc-table-chunk{margin-bottom:6px}.designer-doc-table-flow-inner{border:1px solid #c0c8d4;background:#fff;overflow:visible}.designer-doc-equipment-table thead{display:table-header-group}.designer-doc-equipment-table tbody tr{page-break-inside:avoid;break-inside:avoid-page}.designer-doc-flow-block,.designer-doc-flow-signature,.designer-doc-flow-signatures-row{break-inside:avoid-page;page-break-inside:avoid}.designer-doc-sc-info,.designer-doc-sc-highlight,.designer-doc-sc-confirmation{break-inside:auto;page-break-inside:auto}.designer-doc-sc-heading{font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:.08em;color:#1e3a5f;margin:0 0 7px;padding-bottom:4px;border-bottom:1px solid #c8d4e0}.designer-doc-sc-info-body{display:grid;gap:4px}.designer-doc-sc-row{display:flex;flex-wrap:wrap;gap:4px;font-size:10px;line-height:1.45}.designer-doc-sc-label{font-weight:700;color:#334155;flex:0 0 auto}.designer-doc-sc-value{color:#0f1e35;font-weight:600;word-break:break-word}.designer-doc-sc-highlight{border:1px solid #d8e0eb;border-radius:8px;background:#f8fafc;padding:10px 12px}.designer-doc-sc-content-body{font-size:10.5px;line-height:1.48;color:#0f1e35;white-space:pre-wrap;word-break:break-word;font-weight:500}.designer-doc-sc-confirmation{font-size:10.5px;line-height:1.45;color:#334155;font-style:italic;padding:2px 0}.designer-doc-flow-signatures-row{display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap}.designer-doc-sc-signatures{display:grid;grid-template-columns:1fr 1fr;gap:16px;width:100%}.designer-doc-sc-signatures .designer-doc-sc-signature{margin-left:0!important;max-width:none!important;width:auto!important}.designer-doc-sc-sig-label{font-size:10.5px;font-weight:800;color:#0f1e35;display:block;margin-bottom:40px}.designer-doc-sc-sig-line{border-top:1.2px dotted #8090a8;padding-top:5px;font-size:8.5px;color:#666;text-align:center}.designer-doc-sc-footer{margin-top:10px;padding-top:6px;border-top:1px solid #dde3ec;color:#888!important;text-align:center;line-height:1.35}.designer-doc-flow-signatures-row .designer-doc-flow-block,.designer-doc-flow-signatures-row .designer-doc-flow-signature{flex:1 1 240px;margin-left:0!important;width:auto!important;max-width:100%}.designer-doc-page-number{position:absolute;left:20mm;right:20mm;bottom:6mm;display:flex;justify-content:flex-end;font-size:8px;color:#64748b}.designer-doc-page{position:relative;width:${DOCUMENT_DESIGNER_PAGE.width}px;min-height:${DOCUMENT_DESIGNER_PAGE.height}px;background:#fff;overflow:visible;box-shadow:0 0 0 1px #cbd5e1}.designer-doc-toolbar{position:sticky;top:0;z-index:2;display:flex;justify-content:flex-end;padding:8px 12px;background:#fff;border-bottom:1px solid #dde3ed;width:100%}.designer-doc-toolbar button{border:1.5px solid #1e3a5f;border-radius:6px;background:#1e3a5f;color:#fff;padding:6px 14px;font-weight:700;cursor:pointer;font-size:11px}@media print{html,body{background:#fff!important;min-height:0!important;height:auto!important;display:block!important;margin:0!important;padding:0!important;overflow:visible!important}.designer-doc-body{padding:0!important;gap:0!important}.designer-doc-print-page{width:210mm!important;height:296mm!important;min-height:0!important;box-shadow:none!important;margin:0!important;overflow:hidden!important}.designer-doc-print-page:last-child{page-break-after:avoid!important;break-after:avoid-page!important}.designer-doc-toolbar{display:none!important}}`;
}

export function renderDesignerDocumentHtml(template, context = {}, { preview = true, company = getCompanyProfile(), title = '' } = {}) {
  const normalized = normalizeDocumentDesignerTemplate(template, template?.documentTypeId);
  const layoutTemplate = normalized.documentTypeId === 'serviceCompletion'
    ? resolveServiceCompletionDesignerTemplate(normalized)
    : normalized.documentTypeId === 'serviceReport'
      ? resolveServiceReportDesignerTemplate(normalized)
      : normalized;
  const renderContext = { ...context, documentTypeId: layoutTemplate.documentTypeId };
  const hasFlowLayout = ['serviceCompletion', 'serviceReport'].includes(layoutTemplate.documentTypeId)
    || layoutTemplate.elements.some((element) => element.visible !== false && (
      element.kind === 'table' || element.summaryRole === 'serviceCompletionFlow' || element.summaryRole === 'serviceWorkDescription'
    ));
  const bodyHtml = hasFlowLayout
    ? renderDocumentDesignerPaginatedHtml(layoutTemplate, renderContext, company)
    : `<div class="designer-doc-page">${layoutTemplate.elements.map((element) => renderDocumentDesignerElementHtml(element, renderContext, company)).join('')}</div>`;
  const docTitle = escapeHtml(title || layoutTemplate.name || 'Dokument');
  const toolbar = preview ? '' : '<div class="designer-doc-toolbar"><button type="button" onclick="window.print()">Drukuj / zapisz PDF</button></div>';
  return `<!doctype html><html lang="pl"><head><meta charset="utf-8"/><title>${docTitle}</title><style>${createDesignerDocumentLayoutCss()}</style></head><body class="designer-doc-body">${toolbar}${bodyHtml}</body></html>`;
}

export function buildDocumentDesignerHtml(template, context = {}, options = {}) {
  return renderDesignerDocumentHtml(template, context, options);
}

export function termsTextToArray(value) {
  const lines = String(value ?? '')
    .split('\n')
    .map((line) => line.trim().replace(/^[-*]\s*/, ''))
    .filter(Boolean);
  return lines.length ? lines : DEFAULT_RENTAL_AGREEMENT_TERMS;
}

export function mapSharedTemplateToRentalAgreementTemplate(sharedTemplate, fallbackTemplate = getRentalAgreementTemplate()) {
  const fallback = normalizeRentalAgreementTemplate(fallbackTemplate);
  const normalized = normalizeSharedDocumentTemplate(sharedTemplate, sharedTemplate, 'rentalAgreement');
  return normalizeRentalAgreementTemplate({
    ...fallback,
    documentTitle: normalized.title || fallback.documentTitle,
    introText: normalized.introText || fallback.introText,
    issuerText: normalized.issuerText || fallback.issuerText,
    borrowerText: normalized.borrowerText || fallback.borrowerText,
    termsText: normalized.termsText || fallback.termsText,
    footerText: normalized.footerText || fallback.footerText,
    sectionVisibility: { ...fallback.sectionVisibility, ...normalized.sectionVisibility },
    sectionOrder: normalized.sectionOrder?.length ? normalized.sectionOrder : fallback.sectionOrder,
    columns: normalized.columns?.length ? normalized.columns : fallback.columns,
    terms: termsTextToArray(normalized.termsText || fallback.termsText)
  });
}
