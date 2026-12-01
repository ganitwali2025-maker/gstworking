import * as XLSX from 'xlsx';

/**
 * Universal Excel export helper
 */
export function exportToExcel(data: any[], filename: string) {
  try {
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
    XLSX.writeFile(wb, `${filename}.xlsx`);
  } catch (err) {
    console.error('Error exporting to Excel:', err);
  }
}
