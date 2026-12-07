import React from 'react';
import {
  FlagIcon,
  PhoneIcon,
  PlayIcon,
  CheckIcon,
  ForwardIcon,
  ArrowPathIcon,
  XMarkIcon,
  MegaphoneIcon,
  InboxIcon,
} from '@heroicons/react/24/outline';
import StatusBadge from './StatusBadge';
import Button from '../ui/Button';
import {
  formatTokenNumber,
  formatTime,
  timeAgo,
  getPriorityLabel,
} from '../../utils/formatters';

export function QueueTable({
  tokens = [],
  onCallNext,
  onStart,
  onComplete,
  onSkip,
  onRecall,
  onCancel,
  role = 'doctor',
  isLoading = false,
}) {
  const isDoctor = role === 'doctor' || role === 'DOCTOR';
  const isReceptionist = role === 'receptionist' || role === 'RECEPTIONIST';
  const isAdmin = role === 'admin' || role === 'ADMIN';

  if (isLoading) {
    return (
      <div className="table-wrapper bg-white shadow-sm">
        <table className="table">
          <thead>
            <tr>
              <th>Pos</th>
              <th>Token #</th>
              <th>Patient</th>
              <th>Priority</th>
              <th>Status</th>
              <th>Created</th>
              <th className="text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {[...Array(5)].map((_, i) => (
              <tr key={i} className="animate-pulse">
                <td className="py-4">
                  <div className="h-4 w-6 bg-gray-200 rounded"></div>
                </td>
                <td className="py-4">
                  <div className="h-6 w-14 bg-gray-200 rounded-lg"></div>
                </td>
                <td className="py-4">
                  <div className="h-4 w-32 bg-gray-200 rounded mb-1.5"></div>
                  <div className="h-3 w-20 bg-gray-100 rounded"></div>
                </td>
                <td className="py-4">
                  <div className="h-5 w-20 bg-gray-200 rounded-full"></div>
                </td>
                <td className="py-4">
                  <div className="h-5 w-24 bg-gray-200 rounded-full"></div>
                </td>
                <td className="py-4">
                  <div className="h-4 w-16 bg-gray-200 rounded"></div>
                </td>
                <td className="py-4 text-right">
                  <div className="h-8 w-24 bg-gray-200 rounded-xl ml-auto"></div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (!tokens || tokens.length === 0) {
    return (
      <div className="empty-state bg-white rounded-2xl border border-gray-100 shadow-sm p-12">
        <div className="w-16 h-16 rounded-2xl bg-gray-50 flex items-center justify-center text-gray-400 mb-4">
          <InboxIcon className="w-8 h-8" />
        </div>
        <h3 className="empty-state-title">No patients in queue</h3>
        <p className="empty-state-desc">
          There are currently no patients waiting in this queue. Newly registered tokens will appear here automatically in real time.
        </p>
      </div>
    );
  }

  return (
    <div className="table-wrapper bg-white shadow-sm border border-gray-100">
      <table className="table">
        <thead>
          <tr>
            <th className="w-14 text-center">Pos</th>
            <th>Token #</th>
            <th>Patient Details</th>
            <th>Priority</th>
            <th>Status</th>
            <th>Time</th>
            <th className="text-right pr-6">Actions</th>
          </tr>
        </thead>
        <tbody>
          {tokens.map((token, index) => {
            const tokenNum = formatTokenNumber(token.token_number || token.tokenNumber);
            const status = String(token.status || 'WAITING').toUpperCase();
            const position = token.queue_position !== undefined && token.queue_position !== null
              ? token.queue_position
              : index + 1;

            const patientName =
              token.patient_name ||
              token.patient?.name ||
              (token.patient?.first_name ? `${token.patient.first_name} ${token.patient.last_name || ''}`.trim() : 'Anonymous');

            const age = token.patient?.age || token.patient_age;
            const gender = token.patient?.gender || token.patient_gender;
            const phone = token.patient?.phone || token.patient_phone;

            const isPriority =
              token.priority === true ||
              Number(token.priority_score) > 0 ||
              Number(token.priority) > 0 ||
              Boolean(token.priority_category);

            const priorityCategory = token.priority_category || (isPriority ? 'Priority' : null);

            return (
              <tr
                key={token.id || token._id || index}
                className={`transition-colors ${
                  status === 'CALLED'
                    ? 'bg-blue-50/60 hover:bg-blue-50'
                    : status === 'IN_CONSULTATION'
                    ? 'bg-emerald-50/50 hover:bg-emerald-50'
                    : ''
                }`}
              >
                {/* Position */}
                <td className="text-center font-semibold text-gray-400">
                  {['WAITING', 'APPROACHING'].includes(status) ? `#${position}` : '—'}
                </td>

                {/* Token Number */}
                <td>
                  <div className="inline-flex items-center px-3 py-1 rounded-xl bg-primary-50 text-primary-700 font-bold font-mono text-base border border-primary-100">
                    {tokenNum}
                  </div>
                </td>

                {/* Patient */}
                <td>
                  <div className="font-semibold text-gray-900 leading-tight">
                    {patientName}
                  </div>
                  <div className="flex items-center gap-2 text-xs text-gray-500 mt-0.5">
                    {age && <span>{age} yrs</span>}
                    {age && gender && <span>•</span>}
                    {gender && <span className="capitalize">{gender}</span>}
                    {phone && (
                      <>
                        <span>•</span>
                        <span className="inline-flex items-center gap-0.5">
                          <PhoneIcon className="w-3 h-3 text-gray-400" />
                          {phone}
                        </span>
                      </>
                    )}
                  </div>
                </td>

                {/* Priority */}
                <td>
                  {isPriority ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                      <FlagIcon className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                      <span>{getPriorityLabel(true, priorityCategory)}</span>
                    </span>
                  ) : (
                    <span className="text-xs text-gray-400 font-normal">Normal</span>
                  )}
                </td>

                {/* Status */}
                <td>
                  <StatusBadge status={status} size="sm" />
                </td>

                {/* Created / Wait Time */}
                <td>
                  <span
                    className="text-xs text-gray-600 block whitespace-nowrap"
                    title={formatTime(token.created_at || token.createdAt)}
                  >
                    {timeAgo(token.created_at || token.createdAt)}
                  </span>
                </td>

                {/* Actions */}
                <td className="text-right pr-6 whitespace-nowrap">
                  <div className="inline-flex items-center justify-end gap-1.5">
                    {/* Doctor Controls */}
                    {isDoctor && (
                      <>
                        {['WAITING', 'APPROACHING'].includes(status) && onCallNext && (
                          <Button
                            size="sm"
                            variant="primary"
                            leftIcon={<MegaphoneIcon className="w-3.5 h-3.5" />}
                            onClick={() => onCallNext(token)}
                          >
                            Call
                          </Button>
                        )}

                        {status === 'CALLED' && (
                          <>
                            {onStart && (
                              <Button
                                size="sm"
                                variant="success"
                                leftIcon={<PlayIcon className="w-3.5 h-3.5" />}
                                onClick={() => onStart(token)}
                              >
                                Start
                              </Button>
                            )}
                            {onSkip && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="!border-red-300 !text-red-600 hover:!bg-red-50"
                                leftIcon={<ForwardIcon className="w-3.5 h-3.5" />}
                                onClick={() => onSkip(token)}
                              >
                                Skip
                              </Button>
                            )}
                          </>
                        )}

                        {status === 'IN_CONSULTATION' && onComplete && (
                          <Button
                            size="sm"
                            variant="teal"
                            leftIcon={<CheckIcon className="w-3.5 h-3.5" />}
                            onClick={() => onComplete(token)}
                          >
                            Complete
                          </Button>
                        )}

                        {status === 'SKIPPED' && onRecall && (
                          <Button
                            size="sm"
                            variant="secondary"
                            leftIcon={<ArrowPathIcon className="w-3.5 h-3.5" />}
                            onClick={() => onRecall(token)}
                          >
                            Recall
                          </Button>
                        )}
                      </>
                    )}

                    {/* Receptionist / Admin Controls */}
                    {(isReceptionist || isAdmin) && (
                      <>
                        {['WAITING', 'APPROACHING'].includes(status) && onCancel && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="!text-red-600 hover:!bg-red-50"
                            leftIcon={<XMarkIcon className="w-3.5 h-3.5" />}
                            onClick={() => onCancel(token)}
                          >
                            Cancel
                          </Button>
                        )}

                        {status === 'SKIPPED' && onRecall && (
                          <Button
                            size="sm"
                            variant="secondary"
                            leftIcon={<ArrowPathIcon className="w-3.5 h-3.5" />}
                            onClick={() => onRecall(token)}
                          >
                            Recall
                          </Button>
                        )}
                      </>
                    )}

                    {/* Status with no pending actions */}
                    {['COMPLETED', 'CANCELLED'].includes(status) && (
                      <span className="text-xs text-gray-400 italic">No actions</span>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default QueueTable;
