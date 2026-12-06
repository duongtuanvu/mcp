CREATE TABLE IF NOT EXISTS classrooms (
 id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 80), grade INTEGER NOT NULL CHECK(grade BETWEEN 1 AND 5),
 invite_hash TEXT UNIQUE, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_classrooms_owner ON classrooms(owner_id);
CREATE TABLE IF NOT EXISTS classroom_members (
 id TEXT PRIMARY KEY, classroom_id TEXT NOT NULL REFERENCES classrooms(id) ON DELETE CASCADE,
 profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
 alias TEXT NOT NULL CHECK(length(alias) BETWEEN 1 AND 32), joined_at INTEGER NOT NULL,
 UNIQUE(classroom_id,profile_id), UNIQUE(classroom_id,id)
);
CREATE INDEX IF NOT EXISTS idx_class_members_profile ON classroom_members(profile_id);
CREATE TABLE IF NOT EXISTS classroom_assignments (
 id TEXT PRIMARY KEY, classroom_id TEXT NOT NULL REFERENCES classrooms(id) ON DELETE CASCADE,
 title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 80), subject INTEGER NOT NULL CHECK(subject BETWEEN 0 AND 3),
 level TEXT NOT NULL CHECK(level IN ('medium','hard','very-hard')), bank_version INTEGER NOT NULL,
 questions TEXT NOT NULL, total INTEGER NOT NULL CHECK(total BETWEEN 5 AND 30),
 due_at INTEGER NOT NULL, created_at INTEGER NOT NULL, UNIQUE(classroom_id,id)
);
CREATE INDEX IF NOT EXISTS idx_class_assignments_class ON classroom_assignments(classroom_id,created_at DESC);
CREATE TABLE IF NOT EXISTS classroom_submissions (
 classroom_id TEXT NOT NULL, assignment_id TEXT NOT NULL, member_id TEXT NOT NULL,
 correct INTEGER NOT NULL CHECK(correct >= 0), total INTEGER NOT NULL CHECK(total BETWEEN 5 AND 30 AND correct <= total),
 submitted_at INTEGER NOT NULL, PRIMARY KEY(assignment_id,member_id),
 FOREIGN KEY(classroom_id,assignment_id) REFERENCES classroom_assignments(classroom_id,id) ON DELETE CASCADE,
 FOREIGN KEY(classroom_id,member_id) REFERENCES classroom_members(classroom_id,id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_class_submissions_member ON classroom_submissions(member_id);
