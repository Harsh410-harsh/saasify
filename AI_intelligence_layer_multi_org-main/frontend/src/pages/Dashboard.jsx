import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../services/api';
import {
  Building,
  FolderKanban,
  ShieldCheck,
  Zap,
  AlertTriangle,
  TrendingUp,
  CheckCircle2,
  Clock,
  ListChecks,
  Award,
  ArrowRight,
  ClipboardCheck,
} from 'lucide-react';
import AIInsightsPanel from '../components/AIInsightsPanel';
import { useSocket } from '../context/SocketContext';
import ActivityFeed from '../components/ActivityFeed';
import { toast } from 'sonner';

const Dashboard = () => {
  const { user, upgradeUserPlan } = useAuth();
  const socket = useSocket();
  const [upgrading, setUpgrading] = useState(false);
  const queryClient = useQueryClient();
  const isAdmin = user?.role === 'ORG_ADMIN';

  React.useEffect(() => {
    if (!socket) return;
    const handleIntelligenceUpdated = () => {
      queryClient.invalidateQueries(['intelligenceRisks']);
      queryClient.invalidateQueries(['intelligenceEfficiency']);
      queryClient.invalidateQueries(['dashboardProjects']);
      queryClient.invalidateQueries(['pendingReportsCount']);
    };
    socket.on('intelligenceUpdated', handleIntelligenceUpdated);
    socket.on('REPORT_SUBMITTED', handleIntelligenceUpdated);
    socket.on('REPORT_REVIEWED', handleIntelligenceUpdated);
    return () => {
      socket.off('intelligenceUpdated', handleIntelligenceUpdated);
      socket.off('REPORT_SUBMITTED', handleIntelligenceUpdated);
      socket.off('REPORT_REVIEWED', handleIntelligenceUpdated);
    };
  }, [socket, queryClient]);

  const { data: stats = { totalProjects: 0 }, isLoading: loadingStats } = useQuery({
    queryKey: ['dashboardStats'],
    queryFn: async () => {
      const { data } = await api.get('/projects?limit=1');
      return { totalProjects: data.pagination.total };
    },
    staleTime: 5 * 60 * 1000,
  });

  const { data: projectList = [] } = useQuery({
    queryKey: ['dashboardProjects'],
    queryFn: async () => {
      const { data } = await api.get('/projects/insights?status=ALL&sortBy=newest');
      return data.data || [];
    },
    staleTime: 60 * 1000,
  });

  const { data: pendingReports = [] } = useQuery({
    queryKey: ['dashboardPendingReports'],
    queryFn: async () => {
      const { data } = await api.get('/reports?status=PENDING_REVIEW');
      return data.data || [];
    },
    enabled: Boolean(isAdmin),
    staleTime: 30 * 1000,
  });

  const { data: myTasks = [] } = useQuery({
    queryKey: ['myTasks'],
    queryFn: async () => {
      const { data } = await api.get('/tasks/my');
      return data.data || [];
    },
    staleTime: 30 * 1000,
  });

  const { data: efficiencyData, isLoading: loadingEfficiency } = useQuery({
    queryKey: ['intelligenceEfficiency'],
    queryFn: async () => {
      const { data } = await api.get('/intelligence/efficiency');
      return data.data;
    },
  });

  const { data: risksData } = useQuery({
    queryKey: ['intelligenceRisks'],
    queryFn: async () => {
      const { data } = await api.get('/intelligence/risks');
      return data.data;
    },
  });

  const handleUpgrade = async () => {
    setUpgrading(true);
    try {
      await upgradeUserPlan();
      toast.success('Successfully upgraded to PRO plan! All features unlocked.');
    } catch {
      toast.error('Failed to upgrade plan.');
    } finally {
      setUpgrading(false);
    }
  };

  if (loadingStats || loadingEfficiency) {
    return (
      <div className="space-y-6 animate-pulse p-2">
        <div className="h-8 bg-gray-200 rounded-xl w-48 mb-2"></div>
        <div className="h-4 bg-gray-200 rounded w-64 mb-8"></div>

        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm h-[100px] flex items-center">
              <div className="w-12 h-12 bg-gray-100 rounded-xl mr-4 flex-shrink-0"></div>
              <div className="flex-1 space-y-2">
                <div className="h-3 bg-gray-100 rounded w-1/2"></div>
                <div className="h-5 bg-gray-200 rounded w-3/4"></div>
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 mt-8">
          <div className="xl:col-span-2 h-64 bg-gray-100 rounded-2xl"></div>
          <div className="xl:col-span-1 h-64 bg-gray-100 rounded-2xl"></div>
        </div>
      </div>
    );
  }

  const isPro = user?.orgId?.subscriptionPlan === 'PRO';

  // Aggregate organization-wide task metrics from active projects
  const orgTaskTotals = projectList.reduce(
    (acc, p) => {
      const st = p.taskStats || {};
      acc.total += st.totalTasks || 0;
      acc.completed += st.completedTasks || 0;
      acc.underReview += st.underReviewTasks || 0;
      acc.pending += (st.pendingTasks || 0) + (st.rejectedTasks || 0);
      acc.remaining += st.remainingTasks || 0;
      return acc;
    },
    { total: 0, completed: 0, underReview: 0, pending: 0, remaining: 0 }
  );

  const readyProjectsCount = projectList.filter((p) => p.completionStatus === 'READY_FOR_REVIEW').length;
  const myActionableTasks = myTasks.filter((t) => ['PENDING', 'IN_PROGRESS', 'REJECTED'].includes(t.status)).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between">
        <div>
          <div className="flex items-center space-x-3 mb-2">
            <h1 className="text-3xl font-bold text-gray-900 tracking-tight">Dashboard</h1>
            <span
              className={`px-3 py-1 rounded-full text-xs font-bold ${
                isAdmin ? 'bg-purple-100 text-purple-700' : 'bg-indigo-100 text-indigo-700'
              }`}
            >
              {isAdmin ? 'Admin' : 'Member'}
            </span>
          </div>
          <p className="mt-1 text-sm text-gray-500">
            Welcome back, <span className="font-medium text-gray-900">{user?.name}</span>. Here's what's happening.
          </p>
        </div>

        {!isPro && isAdmin && (
          <button
            onClick={handleUpgrade}
            disabled={upgrading}
            className="mt-4 md:mt-0 flex items-center justify-center px-4 py-2 border border-transparent text-sm font-medium rounded-xl shadow-sm text-white bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 transition-all disabled:opacity-50"
          >
            <Zap className="w-4 h-4 mr-2" /> {upgrading ? 'Upgrading...' : 'Upgrade to PRO'}
          </button>
        )}
      </div>

      {/* Admin Verification Alert Banner */}
      {isAdmin && (pendingReports.length > 0 || readyProjectsCount > 0) && (
        <div className="bg-gradient-to-r from-indigo-600 to-purple-600 rounded-2xl p-5 text-white shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="font-bold text-base flex items-center gap-2">
              <Award className="w-5 h-5" />
              Admin Verification Required
            </h3>
            <p className="text-xs text-indigo-100">
              {pendingReports.length > 0 && `${pendingReports.length} task completion report(s) awaiting review. `}
              {readyProjectsCount > 0 && `${readyProjectsCount} project(s) ready for final completion approval.`}
            </p>
          </div>
          <Link
            to="/approvals"
            className="px-4 py-2 bg-white text-indigo-700 rounded-xl text-xs font-bold shadow hover:bg-indigo-50 transition-colors inline-flex items-center gap-1.5 self-start sm:self-center"
          >
            Open Approval Dashboard <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      )}

      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
        <div className="bg-white overflow-hidden shadow-sm border border-gray-100 rounded-2xl transition-all hover:shadow-md">
          <div className="p-5 flex items-center">
            <div className="flex-shrink-0 bg-indigo-50 rounded-xl p-3">
              <Building className="h-6 w-6 text-indigo-600" />
            </div>
            <div className="ml-5 w-0 flex-1">
              <dt className="text-sm font-medium text-gray-500 truncate">Organization</dt>
              <dd className="text-lg font-semibold text-gray-900 truncate">{user?.orgId?.name || 'Loading...'}</dd>
            </div>
          </div>
        </div>

        <div className="bg-white overflow-hidden shadow-sm border border-gray-100 rounded-2xl transition-all hover:shadow-md">
          <div className="p-5 flex items-center">
            <div className="flex-shrink-0 bg-purple-50 rounded-xl p-3">
              <ShieldCheck className="h-6 w-6 text-purple-600" />
            </div>
            <div className="ml-5 w-0 flex-1">
              <dt className="text-sm font-medium text-gray-500 truncate">Current Plan</dt>
              <dd className="flex items-center">
                <div className="text-lg font-semibold text-gray-900">{user?.orgId?.subscriptionPlan || 'FREE'}</div>
                {isPro && <Zap className="w-4 h-4 text-yellow-500 ml-2" />}
              </dd>
            </div>
          </div>
        </div>

        <div className="bg-white overflow-hidden shadow-sm border border-gray-100 rounded-2xl transition-all hover:shadow-md">
          <div className="p-5 flex items-center">
            <div className="flex-shrink-0 bg-green-50 rounded-xl p-3">
              <FolderKanban className="h-6 w-6 text-green-600" />
            </div>
            <div className="ml-5 w-0 flex-1">
              <dt className="text-sm font-medium text-gray-500 truncate">Total Projects</dt>
              <dd className="text-lg font-semibold text-gray-900">{stats.totalProjects}</dd>
            </div>
          </div>
        </div>

        <div className="bg-white overflow-hidden shadow-sm border border-gray-100 rounded-2xl transition-all hover:shadow-md">
          <div className="p-5 flex items-center">
            <div className="flex-shrink-0 bg-blue-50 rounded-xl p-3">
              <TrendingUp className="h-6 w-6 text-blue-600" />
            </div>
            <div className="ml-5 w-0 flex-1">
              <dt className="text-sm font-medium text-gray-500 truncate">Efficiency Score</dt>
              <dd className="flex items-baseline">
                <div className="text-lg font-semibold text-gray-900">{efficiencyData?.efficiencyScore || 0}/100</div>
                <span className="ml-2 text-sm text-gray-500 font-medium bg-gray-100 px-2 py-0.5 rounded-full">
                  {efficiencyData?.status || 'N/A'}
                </span>
              </dd>
            </div>
          </div>
        </div>
      </div>

      {/* Task Statistics & Project Progress Overview */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2">
              <ListChecks className="w-5 h-5 text-indigo-600" />
              Project Progress & Task Breakdown
            </h3>
            <p className="text-xs text-gray-500 mt-0.5">
              Automatic progress increases only when task completion reports are approved by an Admin.
            </p>
          </div>
          <Link to="/projects" className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 inline-flex items-center gap-1">
            View All Projects <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="p-4 rounded-xl bg-green-50/70 border border-green-100 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-green-700">Approved Tasks</p>
              <p className="text-2xl font-bold text-green-900 mt-0.5">{orgTaskTotals.completed}</p>
            </div>
            <CheckCircle2 className="w-6 h-6 text-green-600" />
          </div>
          <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-100 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-amber-700">Under Review</p>
              <p className="text-2xl font-bold text-amber-900 mt-0.5">{orgTaskTotals.underReview}</p>
            </div>
            <Clock className="w-6 h-6 text-amber-600" />
          </div>
          <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-100 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-blue-700">Pending / Active</p>
              <p className="text-2xl font-bold text-blue-900 mt-0.5">{orgTaskTotals.pending}</p>
            </div>
            <ListChecks className="w-6 h-6 text-blue-600" />
          </div>
          <div className="p-4 rounded-xl bg-gray-50 border border-gray-200 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-gray-600">Remaining Tasks</p>
              <p className="text-2xl font-bold text-gray-900 mt-0.5">{orgTaskTotals.remaining}</p>
            </div>
            <FolderKanban className="w-6 h-6 text-gray-500" />
          </div>
        </div>

        {projectList.length > 0 && (
          <div className="space-y-3 pt-2">
            {projectList.slice(0, 5).map((p) => {
              const prog = typeof p.progress === 'number' ? p.progress : 0;
              return (
                <div key={p._id} className="p-3.5 rounded-xl bg-gray-50/70 border border-gray-100 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-semibold text-sm text-gray-900 truncate">{p.title}</span>
                      <span
                        className={`px-2 py-0.5 text-[10px] font-bold rounded-full ${
                          p.progressMode === 'MANUAL' ? 'bg-purple-100 text-purple-700' : 'bg-indigo-100 text-indigo-700'
                        }`}
                      >
                        {p.progressMode === 'MANUAL' ? 'Manual' : 'Automatic'}
                      </span>
                      {p.completionStatus === 'READY_FOR_REVIEW' && (
                        <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-amber-100 text-amber-800">
                          Awaiting Final Approval
                        </span>
                      )}
                      {p.completionStatus === 'COMPLETED' && (
                        <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-green-100 text-green-700">
                          Completed
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-gray-600 font-semibold">
                      {p.taskStats?.totalTasks > 0
                        ? `${p.taskStats.completedTasks}/${p.taskStats.totalTasks} tasks • `
                        : ''}
                      <span className="text-indigo-700 font-bold">{prog}%</span>
                    </div>
                  </div>
                  <div className="w-full bg-gray-200 rounded-full h-2 overflow-hidden">
                    <div
                      className={`h-2 rounded-full transition-all ${prog === 100 ? 'bg-green-500' : 'bg-indigo-600'}`}
                      style={{ width: `${prog}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 mt-8">
        <div className="xl:col-span-2 space-y-6">
          {risksData && risksData.length > 0 && (
            <div className="bg-red-50 rounded-2xl border border-red-100 p-6">
              <div className="flex items-center mb-4">
                <AlertTriangle className="w-5 h-5 text-red-600 mr-2" />
                <h3 className="text-lg font-bold text-red-900">Risk Alerts ({risksData.length})</h3>
              </div>
              <div className="space-y-3">
                {risksData.map((risk) => (
                  <div
                    key={risk.projectId}
                    className="bg-white p-4 rounded-xl shadow-sm border border-red-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <h4 className="font-semibold text-gray-900">{risk.title}</h4>
                      <p className="text-sm text-gray-600">{risk.message}</p>
                      <div className="flex flex-wrap gap-2 mt-2">
                        {risk.reasons.map((r, i) => (
                          <span key={i} className="text-xs bg-gray-100 text-gray-600 px-2 py-1 rounded-md">
                            {r}
                          </span>
                        ))}
                      </div>
                    </div>
                    <span
                      className={`px-3 py-1 text-xs font-bold rounded-full ${
                        risk.severity === 'CRITICAL' ? 'bg-red-100 text-red-700' : 'bg-orange-100 text-orange-700'
                      }`}
                    >
                      {risk.severity}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <AIInsightsPanel />
        </div>

        <div className="xl:col-span-1">
          <ActivityFeed />
        </div>
      </div>

      {/* Role-aware Quick Actions */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-lg font-medium text-gray-900 mb-1">Quick Actions</h3>
          {isAdmin ? (
            <p className="text-gray-600 text-sm">
              You are an Admin. Assign tasks, verify completion reports, switch tracking modes, and confirm final project completion.
            </p>
          ) : (
            <p className="text-gray-600 text-sm">
              You have <span className="font-semibold text-indigo-700">{myActionableTasks}</span> actionable assigned task(s). Submit work descriptions and evidence for Admin verification.
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/my-tasks"
            className="px-4 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-xl hover:bg-indigo-100 inline-flex items-center gap-1.5"
          >
            <ClipboardCheck className="w-4 h-4" /> My Tasks & Reports
          </Link>
          {isAdmin && (
            <Link
              to="/approvals"
              className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 inline-flex items-center gap-1.5"
            >
              <ShieldCheck className="w-4 h-4" /> Review Approvals ({pendingReports.length})
            </Link>
          )}
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
