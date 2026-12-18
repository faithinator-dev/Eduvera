# Senate & Academic Board Governance

## Purpose

The Senate workspace is available to school administrators at `/admin/senate`. It provides controlled review of examination setup, teacher-submitted subject results, academic term completion and academic-session closure.

## Examination approval

1. The school administrator creates an examination and assigns its subjects and teachers while the examination is in draft.
2. The administrator submits the examination setup to Senate.
3. Senate records an approval or returns it with a required reason.
4. Only an approved examination can be opened for teacher mark entry.
5. Subject allocations are locked once the examination has been opened or submitted for Senate approval.
6. A legacy examination that was already open when this workflow is introduced must first be closed, then submitted to Senate for retrospective examination approval before its results can be submitted or released.

This workflow approves the examination configuration and its subject allocations. The current examination module does not store confidential question-paper uploads, so this is not yet a question-paper moderation system.

## Teacher result submission

1. Teachers enter marks only for subjects assigned to them.
2. The school administrator closes mark entry for the examination.
3. A teacher can submit their subject result only after every active student in the class has a saved result.
4. Submitted subject results become locked while Senate reviews them.
5. Senate can approve or return a subject result. A return requires a reason.
6. Returned results may be corrected only after the administrator reopens the examination. Reopening a returned result requires an explanation and creates an audit entry.
7. Teachers resubmit corrected subject results for review.
8. The administrator can publish only after all active student marks are complete, the examination has Senate approval, and every allocated subject result has Senate approval.

The student/parent portal query exposes new published examinations only after both Senate approval fields and the examination's published status are satisfied. Existing legacy published examinations with no Senate metadata are grandfathered so this rollout does not unexpectedly hide results that were already available before the workflow existed.

## Academic term and session closure

Senate can mark a term completed only after all examinations associated with that term are published with both Senate approvals (or are previously published legacy examinations with no Senate metadata). Every term closure requires a written Senate resolution.

An active academic session can be closed only when:
- At least one academic term exists.
- Every term is marked completed.
- Every examination in the session is published.
- Each new examination has Senate approval for both its setup and results.

Legacy published examinations created before Senate metadata existed remain valid for closure. Closing a session requires a formal closure resolution and records who closed it, when it was closed, and the resolution note. The school's current-session pointer is cleared so new records do not continue defaulting to the closed session.

After session closure, the session cannot be reactivated. A new session cannot be activated while another session remains active; the current session must first be formally closed through Senate.

Browsing the historical academic archive is separate from closing a session and does not change the active session.

## Audit register

Senate actions are stored in `SenateDecision`, scoped to the school and linked to the acting user and target record. The register records examination submissions/decisions, subject-result submissions/decisions, bulk approvals, reopened result reviews, term closure and session closure. In-app notifications alert assigned teachers when an examination or result decision is recorded, and alert school administrators when teachers submit results for review. Notifications are supplemental; the persisted Senate decision and approval status remain the source of truth.

## Authority model and planned extensions

In this first version, Senate actions are performed by a school administrator account. There is not yet a separate Senate-member directory, configurable quorum, individual member votes, abstentions, meeting calendar, minutes/document attachments, conflict-of-interest declarations or multi-signature approval. Those are possible next governance features; the current audit records must not be mistaken for a multi-member voting record.

## Verification

Run `npm test` after pulling this branch. Browser-test these flows with a test school before production use:
1. Draft examination -> Senate submission -> approval -> open for teacher marks.
2. Complete marks -> close entry -> teacher submission -> Senate approval -> publication.
3. Senate rejection -> administrator reopens with reason -> correction -> resubmission -> approval -> publication.
4. Complete every term and examination -> formal session closure -> new session activation.
5. Confirm student and parent portals do not show new exams before Senate approval and publication.
