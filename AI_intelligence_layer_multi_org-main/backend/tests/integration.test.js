process.env.NODE_ENV = 'test';
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const request = require('supertest');
const fs = require('node:fs');
const path = require('node:path');

const app = require('../src/app');

let mongod;
let adminToken;
let memberToken;
let member2Token;
let otherOrgAdminToken;
let adminUser;
let memberUser;
let member2User;
let projectId;
let taskIds = [];
let reportIds = [];
let uploadedFileNames = [];

const VALID_PNG_BUFFER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53, 0xde,
]);

describe('SAASIFY Full Integration & Security Test Suite', { timeout: 60000 }, () => {
  before(async () => {
    mongod = await MongoMemoryServer.create();
    const uri = mongod.getUri();
    await mongoose.connect(uri);
  });

  after(async () => {
    // Clean up test uploaded files
    const uploadsDir = path.join(__dirname, '../src/public/uploads');
    for (const url of uploadedFileNames) {
      const fname = path.basename(url);
      const fullPath = path.join(uploadsDir, fname);
      if (fs.existsSync(fullPath)) {
        try { fs.unlinkSync(fullPath); } catch {}
      }
    }
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
  });

  it('1. Registers Org A Admin, invites two Members, and registers Org B Admin for isolation checks', async () => {
    const regA = await request(app).post('/api/auth/register').send({
      name: 'Alice Admin',
      email: 'alice@orga.test',
      password: 'Password123!',
      organizationName: 'Org Alpha',
    });
    assert.equal(regA.status, 201);
    assert.ok(regA.body.token);
    adminToken = regA.body.token;
    adminUser = regA.body.user;

    const inv1 = await request(app)
      .post('/api/users/invite')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Bob Member', email: 'bob@orga.test', password: 'Password123!' });
    assert.equal(inv1.status, 201);
    memberUser = inv1.body.data;

    const inv2 = await request(app)
      .post('/api/users/invite')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Charlie Member', email: 'charlie@orga.test', password: 'Password123!' });
    assert.equal(inv2.status, 201);
    member2User = inv2.body.data;

    const loginM1 = await request(app).post('/api/auth/login').send({
      email: 'bob@orga.test',
      password: 'Password123!',
    });
    assert.equal(loginM1.status, 200);
    memberToken = loginM1.body.token;

    const loginM2 = await request(app).post('/api/auth/login').send({
      email: 'charlie@orga.test',
      password: 'Password123!',
    });
    assert.equal(loginM2.status, 200);
    member2Token = loginM2.body.token;

    const regB = await request(app).post('/api/auth/register').send({
      name: 'Eve OrgB',
      email: 'eve@orgb.test',
      password: 'Password123!',
      organizationName: 'Org Beta',
    });
    assert.equal(regB.status, 201);
    otherOrgAdminToken = regB.body.token;
  });

  it('2. Admin creates a project in AUTOMATIC mode and assigns 10 tasks to Member', async () => {
    const projRes = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'AI Billing Pipeline',
        description: 'Build automated multi-org billing intelligence',
        priority: 'High',
        type: 'Feature',
        progressMode: 'AUTOMATIC',
      });
    assert.equal(projRes.status, 201);
    projectId = projRes.body.data._id;
    assert.equal(projRes.body.data.progressMode, 'AUTOMATIC');
    assert.equal(projRes.body.data.progress, 0);

    // Member cannot create projects or tasks
    const memberCreateProj = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ title: 'Unauthorized Project' });
    assert.equal(memberCreateProj.status, 403);

    const memberCreateTask = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ projectId, title: 'Unauthorized Task', assignedTo: memberUser._id });
    assert.equal(memberCreateTask.status, 403);

    // Admin assigns 10 tasks to Bob Member
    for (let i = 1; i <= 10; i++) {
      const tRes = await request(app)
        .post('/api/tasks')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          projectId,
          title: `Task ${i}`,
          description: `Implementation step ${i}`,
          assignedTo: memberUser._id,
          priority: i <= 2 ? 'High' : 'Medium',
        });
      assert.equal(tRes.status, 201);
      taskIds.push(tRes.body.data._id);
    }
    assert.equal(taskIds.length, 10);
  });

  it('3. Member views assigned tasks and cannot directly mark task COMPLETED without Admin approval', async () => {
    const myTasksRes = await request(app)
      .get('/api/tasks/my')
      .set('Authorization', `Bearer ${memberToken}`);
    assert.equal(myTasksRes.status, 200);
    assert.equal(myTasksRes.body.data.length, 10);

    // Member CAN mark task IN_PROGRESS
    const startRes = await request(app)
      .patch(`/api/tasks/${taskIds[0]}/status`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ status: 'IN_PROGRESS' });
    assert.equal(startRes.status, 200);
    assert.equal(startRes.body.data.status, 'IN_PROGRESS');

    // Member CANNOT mark task COMPLETED directly
    const completeAttempt = await request(app)
      .patch(`/api/tasks/${taskIds[0]}/status`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ status: 'COMPLETED' });
    assert.equal(completeAttempt.status, 403);

    // Other Member (Charlie) CANNOT update Bob's task
    const otherMemberAttempt = await request(app)
      .patch(`/api/tasks/${taskIds[0]}/status`)
      .set('Authorization', `Bearer ${member2Token}`)
      .send({ status: 'IN_PROGRESS' });
    assert.equal(otherMemberAttempt.status, 403);
  });

  it('4. Upload validation allows safe PNG screenshots and rejects unsafe or disguised files', async () => {
    // Reject .exe
    const exeRes = await request(app)
      .post('/api/upload/evidence')
      .set('Authorization', `Bearer ${memberToken}`)
      .attach('files', Buffer.from('MZfake-exe'), { filename: 'malware.exe', contentType: 'application/x-msdownload' });
    assert.equal(exeRes.status, 400);

    // Reject .svg (XSS vector)
    const svgRes = await request(app)
      .post('/api/upload/evidence')
      .set('Authorization', `Bearer ${memberToken}`)
      .attach('files', Buffer.from('<svg><script>alert(1)</script></svg>'), { filename: 'xss.svg', contentType: 'image/svg+xml' });
    assert.equal(svgRes.status, 400);

    // Reject disguised .png with invalid magic bytes
    const fakePngRes = await request(app)
      .post('/api/upload/evidence')
      .set('Authorization', `Bearer ${memberToken}`)
      .attach('files', Buffer.from('not-actually-a-png'), { filename: 'fake.png', contentType: 'image/png' });
    assert.equal(fakePngRes.status, 400);

    // Accept valid PNG
    const validRes = await request(app)
      .post('/api/upload/evidence')
      .set('Authorization', `Bearer ${memberToken}`)
      .attach('files', VALID_PNG_BUFFER, { filename: 'screenshot.png', contentType: 'image/png' });
    assert.equal(validRes.status, 200);
    assert.equal(validRes.body.data.length, 1);
    assert.ok(validRes.body.data[0].url.startsWith('/uploads/'));
    uploadedFileNames.push(validRes.body.data[0].url);
  });

  it('5. Member submits completion report with evidence; unassigned Member is blocked; duplicate pending blocked', async () => {
    // Charlie cannot submit report for Bob's task
    const unauthReport = await request(app)
      .post('/api/reports')
      .set('Authorization', `Bearer ${member2Token}`)
      .send({
        taskId: taskIds[0],
        workDescription: 'Trying to submit someone else task',
        evidence: [],
      });
    assert.equal(unauthReport.status, 403);

    // Bob submits valid report for Task 1 with evidence
    const submitRes = await request(app)
      .post('/api/reports')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        taskId: taskIds[0],
        workDescription: 'Implemented Task 1 and verified with unit tests and UI screenshot.',
        evidence: [
          {
            name: 'screenshot.png',
            url: uploadedFileNames[0],
            mimeType: 'image/png',
            size: VALID_PNG_BUFFER.length,
          },
        ],
      });
    assert.equal(submitRes.status, 201);
    assert.equal(submitRes.body.data.status, 'PENDING_REVIEW');
    reportIds.push(submitRes.body.data._id);

    // Duplicate pending report for Task 1 is rejected
    const dupRes = await request(app)
      .post('/api/reports')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        taskId: taskIds[0],
        workDescription: 'Duplicate submission attempt',
      });
    assert.equal(dupRes.status, 409);

    // Pending report does NOT increase automatic progress (still 0%)
    const projCheck = await request(app)
      .get(`/api/projects/${projectId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(projCheck.status, 200);
    assert.equal(projCheck.body.data.progress, 0);
    assert.equal(projCheck.body.data.taskStats.underReviewTasks, 1);
  });

  it('6. Unauthorized Member cannot approve/reject; Admin rejects with feedback; Member resubmits', async () => {
    // Member cannot approve their own report
    const memberApprove = await request(app)
      .patch(`/api/reports/${reportIds[0]}/approve`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({});
    assert.equal(memberApprove.status, 403);

    // Cross-org Admin cannot access or approve Org A report
    const crossOrgApprove = await request(app)
      .patch(`/api/reports/${reportIds[0]}/approve`)
      .set('Authorization', `Bearer ${otherOrgAdminToken}`)
      .send({});
    assert.equal(crossOrgApprove.status, 404);

    // Reject without feedback must fail
    const rejectNoFeedback = await request(app)
      .patch(`/api/reports/${reportIds[0]}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ adminFeedback: '' });
    assert.equal(rejectNoFeedback.status, 400);

    // Reject with feedback
    const rejectRes = await request(app)
      .patch(`/api/reports/${reportIds[0]}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ adminFeedback: 'Please add integration test output in description.' });
    assert.equal(rejectRes.status, 200);
    assert.equal(rejectRes.body.data.status, 'REJECTED');

    // Progress remains 0% after rejection
    const projAfterReject = await request(app)
      .get(`/api/projects/${projectId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(projAfterReject.body.data.progress, 0);

    // Member resubmits rejected report
    const resubmitRes = await request(app)
      .post(`/api/reports/${reportIds[0]}/resubmit`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        workDescription: 'Added integration test output and updated screenshot verification.',
        evidence: [
          {
            name: 'screenshot.png',
            url: uploadedFileNames[0],
            mimeType: 'image/png',
            size: VALID_PNG_BUFFER.length,
          },
        ],
      });
    assert.equal(resubmitRes.status, 201);
    assert.equal(resubmitRes.body.data.isResubmission, true);
    assert.equal(resubmitRes.body.data.submissionNumber, 2);
    reportIds[0] = resubmitRes.body.data._id;
  });

  it('7. Automatic Task-Based Progress: 6 of 10 approved tasks equals 60%, duplicate approval blocked', async () => {
    // Submit reports for tasks 2..6
    for (let i = 1; i < 6; i++) {
      const res = await request(app)
        .post('/api/reports')
        .set('Authorization', `Bearer ${memberToken}`)
        .send({
          taskId: taskIds[i],
          workDescription: `Completed Task ${i + 1} thoroughly and verified.`,
        });
      assert.equal(res.status, 201);
      reportIds.push(res.body.data._id);
    }

    // Approve first 6 reports (Task 1..6)
    for (let i = 0; i < 6; i++) {
      const appRes = await request(app)
        .patch(`/api/reports/${reportIds[i]}/approve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ adminFeedback: 'Verified and approved.' });
      assert.equal(appRes.status, 200);
      assert.equal(appRes.body.data.status, 'APPROVED');
    }

    // Duplicate approval on report 0 must fail with 409
    const dupApprove = await request(app)
      .patch(`/api/reports/${reportIds[0]}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    assert.equal(dupApprove.status, 409);

    // Project progress must be exactly 60% (6 / 10)
    const projRes = await request(app)
      .get(`/api/projects/${projectId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(projRes.status, 200);
    assert.equal(projRes.body.data.progress, 60);
    assert.equal(projRes.body.data.taskStats.completedTasks, 6);
    assert.equal(projRes.body.data.taskStats.remainingTasks, 4);
    assert.equal(projRes.body.data.completionStatus, 'IN_PROGRESS');
  });

  it('8. Manual vs Automatic Progress Modes work cleanly without conflict', async () => {
    // Member cannot switch mode or update progress
    const memberModeAttempt = await request(app)
      .patch(`/api/projects/${projectId}/progress-mode`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ progressMode: 'MANUAL' });
    assert.equal(memberModeAttempt.status, 403);

    // Admin switches to MANUAL mode
    const switchManual = await request(app)
      .patch(`/api/projects/${projectId}/progress-mode`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ progressMode: 'MANUAL' });
    assert.equal(switchManual.status, 200);
    assert.equal(switchManual.body.data.progressMode, 'MANUAL');

    // Member cannot update manual progress
    const memberManualAttempt = await request(app)
      .patch(`/api/projects/${projectId}/progress`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ progress: 99 });
    assert.equal(memberManualAttempt.status, 403);

    // Admin sets manual progress to 75%
    const manualSet = await request(app)
      .patch(`/api/projects/${projectId}/progress`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ progress: 75 });
    assert.equal(manualSet.status, 200);
    assert.equal(manualSet.body.data.progress, 75);

    // Submit & approve Task 7 while in MANUAL mode -> progress remains 75% (Admin control)
    const rep7 = await request(app)
      .post('/api/reports')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ taskId: taskIds[6], workDescription: 'Completed Task 7 in manual mode.' });
    assert.equal(rep7.status, 201);
    const app7 = await request(app)
      .patch(`/api/reports/${rep7.body.data._id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    assert.equal(app7.status, 200);
    assert.equal(app7.body.projectProgress, 75);

    // Switch back to AUTOMATIC mode -> recalculates to 70% (7 / 10)
    const switchAuto = await request(app)
      .patch(`/api/projects/${projectId}/progress-mode`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ progressMode: 'AUTOMATIC' });
    assert.equal(switchAuto.status, 200);
    assert.equal(switchAuto.body.data.progressMode, 'AUTOMATIC');
    assert.equal(switchAuto.body.data.progress, 70);
  });

  it('9. Final Project Completion requires Admin verification even after 100% of tasks are approved', async () => {
    // Cannot finalize while 3 tasks remain unapproved
    const prematureComplete = await request(app)
      .post(`/api/projects/${projectId}/complete`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    assert.equal(prematureComplete.status, 400);

    // Submit and approve remaining tasks 8..10
    for (let i = 7; i < 10; i++) {
      const rep = await request(app)
        .post('/api/reports')
        .set('Authorization', `Bearer ${memberToken}`)
        .send({ taskId: taskIds[i], workDescription: `Completed Task ${i + 1} cleanly.` });
      assert.equal(rep.status, 201);

      const appRes = await request(app)
        .patch(`/api/reports/${rep.body.data._id}/approve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({});
      assert.equal(appRes.status, 200);
    }

    // All 10 tasks approved -> progress 100%, completionStatus READY_FOR_REVIEW, status still NOT DONE
    const readyProj = await request(app)
      .get(`/api/projects/${projectId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(readyProj.status, 200);
    assert.equal(readyProj.body.data.progress, 100);
    assert.equal(readyProj.body.data.completionStatus, 'READY_FOR_REVIEW');
    assert.notEqual(readyProj.body.data.status, 'DONE');

    // Member cannot confirm project completion
    const memberFinalAttempt = await request(app)
      .post(`/api/projects/${projectId}/complete`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({});
    assert.equal(memberFinalAttempt.status, 403);

    // Member cannot change project status
    const memberStatusAttempt = await request(app)
      .patch(`/api/projects/${projectId}/status`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ status: 'DONE' });
    assert.equal(memberStatusAttempt.status, 403);

    // Admin confirms final project completion
    const finalComplete = await request(app)
      .post(`/api/projects/${projectId}/complete`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ completionNotes: 'All deliverables verified in staging.' });
    assert.equal(finalComplete.status, 200);
    assert.equal(finalComplete.body.data.completionStatus, 'COMPLETED');
    assert.equal(finalComplete.body.data.status, 'DONE');
  });

  it('10. Notifications, Activity History, AI & Analytics endpoints work properly', async () => {
    // Admin notifications include report submitted, evidence uploaded, resubmission, ready for completion
    const adminNotifs = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(adminNotifs.status, 200);
    const adminTypes = new Set(adminNotifs.body.data.map((n) => n.type));
    assert.ok(adminTypes.has('REPORT_SUBMITTED'));
    assert.ok(adminTypes.has('EVIDENCE_UPLOADED'));
    assert.ok(adminTypes.has('REPORT_RESUBMITTED'));
    assert.ok(adminTypes.has('PROJECT_READY_FOR_COMPLETION'));

    // Member notifications include task assigned, submission confirmation, rejected, feedback, approved, project completed
    const memberNotifs = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${memberToken}`);
    assert.equal(memberNotifs.status, 200);
    const memberTypes = new Set(memberNotifs.body.data.map((n) => n.type));
    assert.ok(memberTypes.has('TASK_ASSIGNED'));
    assert.ok(memberTypes.has('REPORT_SUBMITTED_CONFIRMATION'));
    assert.ok(memberTypes.has('REPORT_REJECTED'));
    assert.ok(memberTypes.has('ADMIN_FEEDBACK_RECEIVED'));
    assert.ok(memberTypes.has('REPORT_APPROVED'));
    assert.ok(memberTypes.has('PROJECT_COMPLETED'));

    // Activity history records submissions, rejections, approvals, progress changes, completion
    const activityRes = await request(app)
      .get('/api/audit/activity?limit=100')
      .set('Authorization', `Bearer ${memberToken}`);
    assert.equal(activityRes.status, 200);
    const actions = new Set(activityRes.body.data.map((a) => a.action));
    assert.ok(actions.has('TASK_ASSIGNED'));
    assert.ok(actions.has('TASK_REPORT_SUBMITTED'));
    assert.ok(actions.has('TASK_REPORT_REJECTED'));
    assert.ok(actions.has('TASK_REPORT_RESUBMITTED'));
    assert.ok(actions.has('TASK_REPORT_APPROVED'));
    assert.ok(actions.has('PROJECT_PROGRESS_MODE_CHANGED'));
    assert.ok(actions.has('PROJECT_PROGRESS_UPDATED'));
    assert.ok(actions.has('PROJECT_COMPLETION_APPROVED'));

    // Audit endpoint remains Admin-only
    const memberAudit = await request(app)
      .get('/api/audit')
      .set('Authorization', `Bearer ${memberToken}`);
    assert.equal(memberAudit.status, 403);

    // Intelligence endpoints work
    const effRes = await request(app)
      .get('/api/intelligence/efficiency')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(effRes.status, 200);
    assert.equal(typeof effRes.body.data.efficiencyScore, 'number');

    // Upgrade to PRO and verify AI & Analytics endpoints
    const upgRes = await request(app)
      .patch('/api/organizations/upgrade')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(upgRes.status, 200);

    const triageRes = await request(app)
      .post('/api/ai/triage')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ description: 'Critical production crash on checkout endpoint' });
    assert.equal(triageRes.status, 200);
    assert.equal(triageRes.body.data.type, 'Bug');

    const analyticsRes = await request(app)
      .get('/api/analytics/dashboard')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(analyticsRes.status, 200);
    assert.equal(analyticsRes.body.data.activeProjects, 1);
  });
});
