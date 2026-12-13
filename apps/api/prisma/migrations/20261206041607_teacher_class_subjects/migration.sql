-- DropIndex
DROP INDEX "idx_teacher_review_queue";

-- CreateTable
CREATE TABLE "teacher_class_subjects" (
    "teacher_id" UUID NOT NULL,
    "class_id" UUID NOT NULL,
    "subject_id" UUID NOT NULL,

    CONSTRAINT "teacher_class_subjects_pkey" PRIMARY KEY ("teacher_id","class_id","subject_id")
);

-- CreateIndex
CREATE INDEX "idx_teacher_class_subject_pair" ON "teacher_class_subjects"("class_id", "subject_id");

-- CreateIndex
CREATE INDEX "idx_teacher_class_subject_subject" ON "teacher_class_subjects"("subject_id");

-- AddForeignKey
ALTER TABLE "teacher_class_subjects" ADD CONSTRAINT "teacher_class_subjects_class_id_subject_id_fkey" FOREIGN KEY ("class_id", "subject_id") REFERENCES "class_subjects"("class_id", "subject_id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "teacher_class_subjects" ADD CONSTRAINT "teacher_class_subjects_teacher_id_fkey" FOREIGN KEY ("teacher_id") REFERENCES "teachers"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
