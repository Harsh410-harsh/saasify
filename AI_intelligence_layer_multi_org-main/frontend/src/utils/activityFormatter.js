export const formatActivityDescription = (log) => {
  const actor = log.userId?.name || 'System';
  const m = log.metadata || {};

  switch (log.action) {
    case 'CREATE_PROJECT':
      return `${actor} created project "${m.title || 'Project'}"`;
    case 'UPDATE_PROJECT':
      return `${actor} updated project details`;
    case 'UPDATE_PROJECT_STATUS':
      return `${actor} moved project status to ${m.status}`;
    case 'DELETE_PROJECT':
      return `${actor} deleted project "${m.title || 'Project'}"`;
    case 'TASK_ASSIGNED':
      return `${actor} assigned task "${m.taskTitle}" to ${m.assignedToName || 'a member'}`;
    case 'TASK_DELETED':
      return `${actor} removed task "${m.taskTitle || 'Task'}"`;
    case 'TASK_REPORT_SUBMITTED':
      return `${actor} submitted completion report for "${m.taskTitle || 'Task'}"`;
    case 'TASK_REPORT_RESUBMITTED':
      return `${actor} resubmitted report (#${m.submissionNumber || 2}) for "${m.taskTitle || 'Task'}"`;
    case 'EVIDENCE_UPLOADED':
      return `${actor} uploaded ${m.files?.length || 1} evidence file(s) for "${m.taskTitle || 'Task'}"`;
    case 'TASK_REPORT_APPROVED':
      return `${actor} approved task report "${m.taskTitle || 'Task'}"`;
    case 'TASK_REPORT_REJECTED':
      return `${actor} rejected task report "${m.taskTitle || 'Task'}"${m.feedback ? `: "${m.feedback}"` : ''}`;
    case 'PROJECT_PROGRESS_MODE_CHANGED':
      return `${actor} switched "${m.projectTitle || 'Project'}" to ${m.progressMode} progress mode (${m.progress ?? 0}%)`;
    case 'PROJECT_PROGRESS_UPDATED':
      return `${actor} updated "${m.projectTitle || 'Project'}" progress to ${m.progress}% (${m.progressMode || 'AUTO'})`;
    case 'PROJECT_READY_FOR_COMPLETION':
      return `All ${m.totalTasks} tasks approved for "${m.projectTitle || 'Project'}" — ready for Admin final review`;
    case 'PROJECT_COMPLETION_APPROVED':
      return `${actor} confirmed final completion of "${m.projectTitle || 'Project'}"`;
    default:
      return `${actor}: ${log.action.replace(/_/g, ' ').toLowerCase()}`;
  }
};
