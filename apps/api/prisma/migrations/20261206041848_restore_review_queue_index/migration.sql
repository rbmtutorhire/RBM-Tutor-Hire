-- CreateIndex
CREATE INDEX "idx_teacher_review_queue" ON "teachers"("approval_status", "submitted_for_review_at") WHERE (approval_status = 'pending');
