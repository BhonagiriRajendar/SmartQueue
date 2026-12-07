import React, { useState, useEffect, useMemo, useCallback } from 'react';
import toast from 'react-hot-toast';
import {
  UserPlusIcon,
  MagnifyingGlassIcon,
  FunnelIcon,
  PencilSquareIcon,
  KeyIcon,
  CheckCircleIcon,
  XCircleIcon,
  ArrowPathIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  UserCircleIcon,
  ShieldCheckIcon,
} from '@heroicons/react/24/outline';
import { usersAPI } from '../../services/api';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import { formatDateTime, timeAgo } from '../../utils/formatters';

const ROLE_OPTIONS = [
  { value: 'all', label: 'All Roles' },
  { value: 'admin', label: 'Admin' },
  { value: 'doctor', label: 'Doctor' },
  { value: 'receptionist', label: 'Receptionist' },
];

const ITEMS_PER_PAGE = 8;

export default function UserManagement() {
  const [users, setUsers] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedRole, setSelectedRole] = useState('all');
  const [currentPage, setCurrentPage] = useState(1);

  // Modal states
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [isConfirmToggleOpen, setIsConfirmToggleOpen] = useState(false);

  // Selected user for action
  const [selectedUser, setSelectedUser] = useState(null);

  // Form states
  const [addForm, setAddForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'receptionist',
  });
  const [editForm, setEditForm] = useState({
    name: '',
    email: '',
    role: 'receptionist',
    is_active: true,
  });
  const [resetPasswordForm, setResetPasswordForm] = useState({
    newPassword: '',
    confirmPassword: '',
  });

  const [formSubmitting, setFormSubmitting] = useState(false);

  // Fetch users
  const fetchUsers = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = {};
      if (selectedRole !== 'all') params.role = selectedRole;
      if (searchTerm.trim()) params.search = searchTerm.trim();

      const response = await usersAPI.list(params);
      setUsers(response.data?.data || []);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load user accounts');
    } finally {
      setIsLoading(false);
    }
  }, [selectedRole, searchTerm]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  // Client filtering fallback and pagination
  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      const matchesRole = selectedRole === 'all' || u.role?.toLowerCase() === selectedRole.toLowerCase();
      const term = searchTerm.toLowerCase().trim();
      const matchesSearch =
        !term ||
        u.name?.toLowerCase().includes(term) ||
        u.email?.toLowerCase().includes(term);
      return matchesRole && matchesSearch;
    });
  }, [users, selectedRole, searchTerm]);

  const totalPages = Math.ceil(filteredUsers.length / ITEMS_PER_PAGE) || 1;
  const paginatedUsers = useMemo(() => {
    const start = (currentPage - 1) * ITEMS_PER_PAGE;
    return filteredUsers.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredUsers, currentPage]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, selectedRole]);

  // Add User
  const handleOpenAddModal = () => {
    setAddForm({
      name: '',
      email: '',
      password: '',
      role: 'receptionist',
    });
    setIsAddModalOpen(true);
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    if (!addForm.name.trim() || !addForm.email.trim() || !addForm.password) {
      toast.error('Please fill in all required fields');
      return;
    }
    if (addForm.password.length < 6) {
      toast.error('Password must be at least 6 characters');
      return;
    }

    setFormSubmitting(true);
    try {
      await usersAPI.create(addForm);
      toast.success('User account created successfully');
      setIsAddModalOpen(false);
      fetchUsers();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create user');
    } finally {
      setFormSubmitting(false);
    }
  };

  // Edit User
  const handleOpenEditModal = (user) => {
    setSelectedUser(user);
    setEditForm({
      name: user.name || '',
      email: user.email || '',
      role: user.role || 'receptionist',
      is_active: Boolean(user.is_active),
    });
    setIsEditModalOpen(true);
  };

  const handleUpdateUser = async (e) => {
    e.preventDefault();
    if (!selectedUser) return;
    if (!editForm.name.trim() || !editForm.email.trim()) {
      toast.error('Name and email are required');
      return;
    }

    setFormSubmitting(true);
    try {
      await usersAPI.update(selectedUser.id, editForm);
      toast.success('User details updated');
      setIsEditModalOpen(false);
      fetchUsers();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update user');
    } finally {
      setFormSubmitting(false);
    }
  };

  // Toggle Active Status
  const handleOpenToggleConfirm = (user) => {
    setSelectedUser(user);
    setIsConfirmToggleOpen(true);
  };

  const handleToggleActive = async () => {
    if (!selectedUser) return;
    const nextState = !selectedUser.is_active;

    setFormSubmitting(true);
    try {
      if (nextState) {
        // Activate
        await usersAPI.update(selectedUser.id, { is_active: true });
        toast.success(`Account for ${selectedUser.name} activated`);
      } else {
        // Deactivate
        await usersAPI.delete(selectedUser.id);
        toast.success(`Account for ${selectedUser.name} deactivated`);
      }
      setIsConfirmToggleOpen(false);
      fetchUsers();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to change account status');
    } finally {
      setFormSubmitting(false);
    }
  };

  // Reset Password
  const handleOpenResetModal = (user) => {
    setSelectedUser(user);
    setResetPasswordForm({ newPassword: '', confirmPassword: '' });
    setIsResetModalOpen(true);
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (!selectedUser) return;
    if (!resetPasswordForm.newPassword || resetPasswordForm.newPassword.length < 6) {
      toast.error('Password must be at least 6 characters');
      return;
    }
    if (resetPasswordForm.newPassword !== resetPasswordForm.confirmPassword) {
      toast.error('Passwords do not match');
      return;
    }

    setFormSubmitting(true);
    try {
      await usersAPI.resetPassword(selectedUser.id, {
        password: resetPasswordForm.newPassword,
      });
      toast.success(`Password reset for ${selectedUser.name}`);
      setIsResetModalOpen(false);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to reset password');
    } finally {
      setFormSubmitting(false);
    }
  };

  const getRoleBadge = (role) => {
    switch (role?.toLowerCase()) {
      case 'admin':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-purple-100 text-purple-800 border border-purple-200">
            <ShieldCheckIcon className="w-3.5 h-3.5" />
            Admin
          </span>
        );
      case 'doctor':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-800 border border-blue-200">
            <UserCircleIcon className="w-3.5 h-3.5" />
            Doctor
          </span>
        );
      case 'receptionist':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-teal-100 text-teal-800 border border-teal-200">
            Receptionist
          </span>
        );
      default:
        return (
          <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-700">
            {role || 'User'}
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 tracking-tight">Staff Management</h1>
          <p className="text-sm text-gray-500 mt-1">
            Manage hospital staff accounts, roles, access permissions, and authentication credentials.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Button
            variant="secondary"
            size="md"
            leftIcon={<ArrowPathIcon className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />}
            onClick={fetchUsers}
            disabled={isLoading}
          >
            Refresh
          </Button>
          <Button
            variant="primary"
            size="md"
            leftIcon={<UserPlusIcon className="w-5 h-5" />}
            onClick={handleOpenAddModal}
          >
            Add New Staff
          </Button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="card-sm flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="relative w-full md:w-80">
          <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400">
            <MagnifyingGlassIcon className="w-4 h-4" />
          </div>
          <input
            type="text"
            className="input pl-10 pr-4 text-sm"
            placeholder="Search by name or email..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>

        <div className="flex items-center gap-3 w-full md:w-auto">
          <div className="flex items-center gap-2 text-sm text-gray-500 shrink-0">
            <FunnelIcon className="w-4 h-4 text-gray-400" />
            <span>Role:</span>
          </div>
          <select
            className="input py-2 text-sm max-w-[200px]"
            value={selectedRole}
            onChange={(e) => setSelectedRole(e.target.value)}
          >
            {ROLE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Users Table */}
      <div className="table-wrapper bg-white shadow-sm border border-gray-100">
        <table className="table">
          <thead>
            <tr>
              <th>Staff Member</th>
              <th>Email</th>
              <th>Role</th>
              <th>Status</th>
              <th>Last Login</th>
              <th className="text-right pr-6">Actions</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              [...Array(5)].map((_, i) => (
                <tr key={i} className="animate-pulse">
                  <td className="py-4">
                    <div className="h-4 w-36 bg-gray-200 rounded mb-1.5"></div>
                    <div className="h-3 w-20 bg-gray-100 rounded"></div>
                  </td>
                  <td className="py-4">
                    <div className="h-4 w-44 bg-gray-200 rounded"></div>
                  </td>
                  <td className="py-4">
                    <div className="h-5 w-20 bg-gray-200 rounded-full"></div>
                  </td>
                  <td className="py-4">
                    <div className="h-5 w-16 bg-gray-200 rounded-full"></div>
                  </td>
                  <td className="py-4">
                    <div className="h-4 w-24 bg-gray-200 rounded"></div>
                  </td>
                  <td className="py-4 text-right pr-6">
                    <div className="h-8 w-28 bg-gray-200 rounded-xl ml-auto"></div>
                  </td>
                </tr>
              ))
            ) : paginatedUsers.length === 0 ? (
              <tr>
                <td colSpan="6" className="py-12 text-center text-gray-400">
                  <UserCircleIcon className="w-12 h-12 mx-auto mb-2 text-gray-300" />
                  <p className="text-base font-semibold text-gray-600">No staff users found</p>
                  <p className="text-sm mt-1">Try adjusting your search criteria or add a new staff member.</p>
                </td>
              </tr>
            ) : (
              paginatedUsers.map((user) => (
                <tr key={user.id} className="hover:bg-gray-50/80 transition-colors">
                  {/* Name */}
                  <td className="font-semibold text-gray-900">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-full bg-primary-100 text-primary-700 flex items-center justify-center font-bold text-sm shrink-0">
                        {user.name?.charAt(0)?.toUpperCase() || 'U'}
                      </div>
                      <div>
                        <div>{user.name}</div>
                        <div className="text-xs font-normal text-gray-400">ID: #{user.id}</div>
                      </div>
                    </div>
                  </td>

                  {/* Email */}
                  <td className="text-gray-600 font-mono text-xs">{user.email}</td>

                  {/* Role */}
                  <td>{getRoleBadge(user.role)}</td>

                  {/* Status Toggle */}
                  <td>
                    {user.is_active ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-800">
                        <CheckCircleIcon className="w-3.5 h-3.5 text-emerald-600" />
                        Active
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-600">
                        <XCircleIcon className="w-3.5 h-3.5 text-gray-400" />
                        Inactive
                      </span>
                    )}
                  </td>

                  {/* Last Login */}
                  <td className="text-xs text-gray-500">
                    {user.last_login_at ? (
                      <span title={formatDateTime(user.last_login_at)}>
                        {timeAgo(user.last_login_at)}
                      </span>
                    ) : (
                      <span className="text-gray-400 italic">Never</span>
                    )}
                  </td>

                  {/* Actions */}
                  <td className="text-right pr-6 whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      {/* Edit */}
                      <button
                        type="button"
                        className="p-1.5 rounded-lg text-gray-500 hover:text-primary-600 hover:bg-primary-50 transition-colors"
                        title="Edit User"
                        onClick={() => handleOpenEditModal(user)}
                      >
                        <PencilSquareIcon className="w-4 h-4" />
                      </button>

                      {/* Reset Password */}
                      <button
                        type="button"
                        className="p-1.5 rounded-lg text-gray-500 hover:text-amber-600 hover:bg-amber-50 transition-colors"
                        title="Reset Password"
                        onClick={() => handleOpenResetModal(user)}
                      >
                        <KeyIcon className="w-4 h-4" />
                      </button>

                      {/* Deactivate/Activate */}
                      <button
                        type="button"
                        className={`p-1.5 rounded-lg transition-colors ${
                          user.is_active
                            ? 'text-gray-400 hover:text-red-600 hover:bg-red-50'
                            : 'text-gray-400 hover:text-emerald-600 hover:bg-emerald-50'
                        }`}
                        title={user.is_active ? 'Deactivate Account' : 'Activate Account'}
                        onClick={() => handleOpenToggleConfirm(user)}
                      >
                        {user.is_active ? (
                          <XCircleIcon className="w-4 h-4" />
                        ) : (
                          <CheckCircleIcon className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      {!isLoading && filteredUsers.length > 0 && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 px-2">
          <div className="text-xs text-gray-500">
            Showing{' '}
            <span className="font-semibold text-gray-800">
              {(currentPage - 1) * ITEMS_PER_PAGE + 1}
            </span>{' '}
            to{' '}
            <span className="font-semibold text-gray-800">
              {Math.min(currentPage * ITEMS_PER_PAGE, filteredUsers.length)}
            </span>{' '}
            of <span className="font-semibold text-gray-800">{filteredUsers.length}</span> staff
          </div>

          <div className="inline-flex items-center gap-2">
            <button
              type="button"
              className="btn btn-sm btn-secondary p-1.5"
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              aria-label="Previous page"
            >
              <ChevronLeftIcon className="w-4 h-4" />
            </button>
            <span className="text-xs font-medium text-gray-700 px-2">
              Page {currentPage} of {totalPages}
            </span>
            <button
              type="button"
              className="btn btn-sm btn-secondary p-1.5"
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              aria-label="Next page"
            >
              <ChevronRightIcon className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Modal: Add User */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        title="Add Staff Member"
        size="md"
      >
        <form onSubmit={handleCreateUser} className="space-y-4">
          <Input
            label="Full Name"
            required
            placeholder="Dr. Sarah Jenkins"
            value={addForm.name}
            onChange={(e) => setAddForm({ ...addForm, name: e.target.value })}
          />

          <Input
            label="Email Address"
            type="email"
            required
            placeholder="sarah.jenkins@hospital.org"
            value={addForm.email}
            onChange={(e) => setAddForm({ ...addForm, email: e.target.value })}
          />

          <Input
            label="Initial Password"
            type="password"
            required
            helperText="Minimum 6 characters"
            placeholder="••••••••"
            value={addForm.password}
            onChange={(e) => setAddForm({ ...addForm, password: e.target.value })}
          />

          <div>
            <label className="label">Staff Role</label>
            <select
              className="input"
              value={addForm.role}
              onChange={(e) => setAddForm({ ...addForm, role: e.target.value })}
            >
              <option value="receptionist">Receptionist (Token generation & queue front-desk)</option>
              <option value="doctor">Doctor (Consultation room caller)</option>
              <option value="admin">Administrator (Full clinic configuration)</option>
            </select>
          </div>

          <div className="pt-4 flex items-center justify-end gap-3 border-t border-gray-100">
            <Button
              variant="secondary"
              type="button"
              onClick={() => setIsAddModalOpen(false)}
              disabled={formSubmitting}
            >
              Cancel
            </Button>
            <Button variant="primary" type="submit" isLoading={formSubmitting}>
              Create Account
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Edit User */}
      <Modal
        isOpen={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        title={`Edit Staff: ${selectedUser?.name || ''}`}
        size="md"
      >
        <form onSubmit={handleUpdateUser} className="space-y-4">
          <Input
            label="Full Name"
            required
            value={editForm.name}
            onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
          />

          <Input
            label="Email Address"
            type="email"
            required
            value={editForm.email}
            onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
          />

          <div>
            <label className="label">Role</label>
            <select
              className="input"
              value={editForm.role}
              onChange={(e) => setEditForm({ ...editForm, role: e.target.value })}
            >
              <option value="receptionist">Receptionist</option>
              <option value="doctor">Doctor</option>
              <option value="admin">Administrator</option>
            </select>
          </div>

          <div className="flex items-center gap-3 pt-2">
            <input
              type="checkbox"
              id="is_active_checkbox"
              className="h-4 w-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500"
              checked={editForm.is_active}
              onChange={(e) => setEditForm({ ...editForm, is_active: e.target.checked })}
            />
            <label htmlFor="is_active_checkbox" className="text-sm font-medium text-gray-700">
              Account is active (can log in and manage queues)
            </label>
          </div>

          <div className="pt-4 flex items-center justify-end gap-3 border-t border-gray-100">
            <Button
              variant="secondary"
              type="button"
              onClick={() => setIsEditModalOpen(false)}
              disabled={formSubmitting}
            >
              Cancel
            </Button>
            <Button variant="primary" type="submit" isLoading={formSubmitting}>
              Save Changes
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Reset Password */}
      <Modal
        isOpen={isResetModalOpen}
        onClose={() => setIsResetModalOpen(false)}
        title={`Reset Password: ${selectedUser?.name || ''}`}
        size="md"
      >
        <form onSubmit={handleResetPassword} className="space-y-4">
          <p className="text-xs text-gray-500">
            Enter a new password for <strong className="text-gray-700">{selectedUser?.email}</strong>.
            The user will immediately need this new password to sign in.
          </p>

          <Input
            label="New Password"
            type="password"
            required
            placeholder="Minimum 6 characters"
            value={resetPasswordForm.newPassword}
            onChange={(e) =>
              setResetPasswordForm({ ...resetPasswordForm, newPassword: e.target.value })
            }
          />

          <Input
            label="Confirm New Password"
            type="password"
            required
            placeholder="Repeat new password"
            value={resetPasswordForm.confirmPassword}
            onChange={(e) =>
              setResetPasswordForm({ ...resetPasswordForm, confirmPassword: e.target.value })
            }
          />

          <div className="pt-4 flex items-center justify-end gap-3 border-t border-gray-100">
            <Button
              variant="secondary"
              type="button"
              onClick={() => setIsResetModalOpen(false)}
              disabled={formSubmitting}
            >
              Cancel
            </Button>
            <Button variant="primary" type="submit" isLoading={formSubmitting}>
              Reset Password
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Confirm Deactivate/Activate */}
      <Modal
        isOpen={isConfirmToggleOpen}
        onClose={() => setIsConfirmToggleOpen(false)}
        title={selectedUser?.is_active ? 'Deactivate Account' : 'Activate Account'}
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-gray-600">
            Are you sure you want to {selectedUser?.is_active ? 'deactivate' : 'activate'} the staff
            account for <strong className="text-gray-900">{selectedUser?.name}</strong>?
          </p>
          {selectedUser?.is_active && (
            <div className="alert alert-warning text-xs">
              Deactivating this account will prevent the user from logging in and viewing queues.
            </div>
          )}

          <div className="pt-4 flex items-center justify-end gap-3 border-t border-gray-100">
            <Button
              variant="secondary"
              type="button"
              onClick={() => setIsConfirmToggleOpen(false)}
              disabled={formSubmitting}
            >
              Cancel
            </Button>
            <Button
              variant={selectedUser?.is_active ? 'danger' : 'success'}
              type="button"
              onClick={handleToggleActive}
              isLoading={formSubmitting}
            >
              {selectedUser?.is_active ? 'Yes, Deactivate' : 'Yes, Activate'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
