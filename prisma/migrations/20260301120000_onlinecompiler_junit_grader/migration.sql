ALTER TABLE "ProblemVersion"
ADD COLUMN "junitTestSource" TEXT,
ADD COLUMN "junitStudentFileName" TEXT NOT NULL DEFAULT 'Main.java';
