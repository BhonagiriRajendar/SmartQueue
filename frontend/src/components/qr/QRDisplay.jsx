import React, { useRef } from 'react';
import { jsPDF } from 'jspdf';
import {
  ArrowDownTrayIcon,
  PrinterIcon,
  QrCodeIcon,
} from '@heroicons/react/24/outline';
import Button from '../ui/Button';
import { formatTokenNumber, formatDateTime } from '../../utils/formatters';

export function QRDisplay({
  qrDataUrl,
  tokenNumber,
  patientName = 'Anonymous',
  doctorName = 'Assigned Doctor',
  departmentName = 'General OPD',
  tokenDate = new Date(),
  hospitalName = 'SmartQueue General Hospital',
  className = '',
}) {
  const ticketRef = useRef(null);
  const formattedToken = formatTokenNumber(tokenNumber);
  const formattedDate = formatDateTime(tokenDate);

  const handleDownloadPDF = () => {
    try {
      // 80mm x 150mm thermal slip ticket size
      const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: [80, 150],
      });

      // Hospital Header
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.setTextColor(30, 58, 138); // Deep Navy
      doc.text(hospitalName, 40, 14, { align: 'center' });

      doc.setFontSize(8);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(100, 116, 139);
      doc.text('OPD Consultation Token', 40, 19, { align: 'center' });

      // Separator Line
      doc.setDrawColor(226, 232, 240);
      doc.setLineDashPattern([1, 1], 0);
      doc.line(8, 23, 72, 23);
      doc.setLineDashPattern([], 0);

      // Token Number Section
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text('YOUR TOKEN NUMBER', 40, 28, { align: 'center' });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(30);
      doc.setTextColor(29, 78, 216); // Royal Blue
      doc.text(formattedToken, 40, 40, { align: 'center' });

      // QR Code Image
      if (qrDataUrl) {
        doc.addImage(qrDataUrl, 'PNG', 20, 45, 40, 40);
      }

      // Separator Line
      doc.setDrawColor(226, 232, 240);
      doc.line(8, 89, 72, 89);

      // Metadata Table
      doc.setFontSize(8);
      doc.setTextColor(71, 85, 105);

      const printRow = (label, value, y) => {
        doc.setFont('helvetica', 'normal');
        doc.text(label, 10, y);
        doc.setFont('helvetica', 'bold');
        // Clip value if too long
        const clipped = value.length > 22 ? value.substring(0, 20) + '...' : value;
        doc.text(clipped, 70, y, { align: 'right' });
      };

      printRow('Patient:', patientName, 96);
      printRow('Doctor:', doctorName, 103);
      printRow('Department:', departmentName, 110);
      printRow('Issued:', formattedDate, 117);

      // Footer Separator
      doc.setLineDashPattern([1, 1], 0);
      doc.line(8, 122, 72, 122);
      doc.setLineDashPattern([], 0);

      // Disclaimer
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7);
      doc.setTextColor(148, 163, 184);
      doc.text('Scan this QR code with your phone camera', 40, 128, { align: 'center' });
      doc.text('anytime to track your live queue status.', 40, 132, { align: 'center' });
      doc.text('Please arrive 10 min before your turn.', 40, 136, { align: 'center' });

      doc.save(`Token_${formattedToken}.pdf`);
    } catch (err) {
      console.error('Failed to generate PDF ticket:', err);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className={`flex flex-col items-center ${className}`.trim()}>
      {/* Printable Ticket Slip Card */}
      <div
        ref={ticketRef}
        className="w-full max-w-sm bg-white rounded-3xl shadow-card-lg border border-gray-100 p-6 flex flex-col items-center text-center relative overflow-hidden"
      >
        {/* Subtle Decorative Top Banner */}
        <div className="absolute top-0 inset-x-0 h-2 bg-gradient-to-r from-primary-600 via-teal-500 to-primary-700" />

        {/* Hospital Header */}
        <h3 className="text-base font-bold text-gray-900 mt-1">{hospitalName}</h3>
        <p className="text-xs text-gray-500 font-medium">OPD Consultation Ticket</p>

        <div className="w-full border-t border-dashed border-gray-200 my-4" />

        {/* Token Number Display */}
        <span className="text-xs uppercase tracking-wider font-semibold text-gray-400">
          Your Token Number
        </span>
        <div className="token-number my-1 text-primary-600">{formattedToken}</div>

        {/* QR Code Container */}
        <div className="my-3 p-3 bg-gray-50 rounded-2xl border border-gray-100 flex items-center justify-center shadow-inner">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={`QR code for token ${formattedToken}`}
              className="w-48 h-48 object-contain rounded-lg"
            />
          ) : (
            <div className="w-48 h-48 flex flex-col items-center justify-center text-gray-300">
              <QrCodeIcon className="w-16 h-16 mb-2" />
              <span className="text-xs">QR Code unavailable</span>
            </div>
          )}
        </div>

        {/* Details Grid */}
        <div className="w-full bg-gray-50/80 rounded-xl p-3.5 space-y-2 text-left text-xs text-gray-600 border border-gray-100 mt-2">
          <div className="flex justify-between items-center">
            <span className="text-gray-400">Patient:</span>
            <span className="font-semibold text-gray-900 truncate max-w-[180px]">{patientName}</span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-gray-400">Doctor:</span>
            <span className="font-semibold text-gray-900 truncate max-w-[180px]">{doctorName}</span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-gray-400">Department:</span>
            <span className="font-semibold text-gray-900 truncate max-w-[180px]">{departmentName}</span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-gray-400">Issued:</span>
            <span className="font-semibold text-gray-800">{formattedDate}</span>
          </div>
        </div>

        {/* Re-scan notice */}
        <p className="text-[11px] text-gray-400 mt-4 leading-relaxed max-w-xs">
          Scan this QR code with your smartphone camera anytime to monitor live queue progress and wait time estimates.
        </p>
      </div>

      {/* Action Buttons (Hidden when printing via .no-print) */}
      <div className="no-print mt-6 flex flex-wrap items-center justify-center gap-3 w-full max-w-sm">
        <Button
          variant="primary"
          className="flex-1"
          leftIcon={<ArrowDownTrayIcon className="w-4 h-4" />}
          onClick={handleDownloadPDF}
        >
          Download PDF
        </Button>
        <Button
          variant="secondary"
          className="flex-1"
          leftIcon={<PrinterIcon className="w-4 h-4" />}
          onClick={handlePrint}
        >
          Print Ticket
        </Button>
      </div>
    </div>
  );
}

export default QRDisplay;
