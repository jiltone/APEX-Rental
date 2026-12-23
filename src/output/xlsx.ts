import { strToU8, zipSync } from 'fflate';
import type { Column, Report } from '../domain/reports';

const xml = (text: string) =>
  text
    // Characters that are not allowed in XML would make Excel reject the file.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

// Positions in the cellXfs list below.
const STYLE = { plain: 0, bold: 1, money: 2, boldMoney: 3, title: 4 };

const STYLES = `${HEAD}<styleSheet xmlns="${MAIN}"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00;[Red]-#,##0.00"/></numFmts><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="16"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="5"><xf/><xf fontId="1" applyFont="1"/><xf numFmtId="164" applyNumberFormat="1"/><xf fontId="1" numFmtId="164" applyFont="1" applyNumberFormat="1"/><xf fontId="2" applyFont="1"/></cellXfs></styleSheet>`;

const textCell = (value: string, style: number) =>
  `<c t="inlineStr" s="${style}"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;

function cell(value: string | number, type: Column['type'], strong = false): string {
  if (typeof value === 'string') return textCell(value, strong ? STYLE.bold : STYLE.plain);
  if (type === 'money') return `<c s="${strong ? STYLE.boldMoney : STYLE.money}"><v>${value / 100}</v></c>`;
  return `<c s="${strong ? STYLE.bold : STYLE.plain}"><v>${value}</v></c>`;
}

/** Builds an Excel workbook with one sheet. Amounts are real numbers, so they can be summed. */
export function reportXlsx(report: Report, businessName: string): Uint8Array {
  const rows: string[] = [textCell(report.title, STYLE.title), textCell(businessName, 0), textCell(`${report.period}. Amounts in LKR.`, 0), ''];
  let columns = 1;
  for (const section of report.sections) {
    columns = Math.max(columns, section.columns.length);
    if (section.title) rows.push(textCell(section.title, STYLE.bold));
    rows.push(section.columns.map((c) => textCell(c.label, STYLE.bold)).join(''));
    for (const row of section.rows) rows.push(row.cells.map((v, i) => cell(v, section.columns[i].type, row.strong)).join(''));
    rows.push('');
  }
  for (const note of report.notes) rows.push(textCell(note, 0));

  const widths = Array.from({ length: columns }, (_, i) => `<col min="${i + 1}" max="${i + 1}" width="${i === 0 ? 34 : 20}" customWidth="1"/>`);
  const sheet = `${HEAD}<worksheet xmlns="${MAIN}"><cols>${widths.join('')}</cols><sheetData>${rows
    .map((cells, i) => `<row r="${i + 1}">${cells}</row>`)
    .join('')}</sheetData></worksheet>`;
  const name = xml(report.title.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31));

  return zipSync({
    '[Content_Types].xml': strToU8(
      `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    ),
    '_rels/.rels': strToU8(
      `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ),
    'xl/workbook.xml': strToU8(
      `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    ),
    'xl/styles.xml': strToU8(STYLES),
    'xl/worksheets/sheet1.xml': strToU8(sheet),
  });
}
