---
inclusion: auto
name: no-md-test-commits
description: Never commit markdown or test files to git
---

# CRITICAL RULE: Never Commit .md, Test Files, or Task Artifacts

## ⛔ NEVER COMMIT THESE FILES

1. **ANY .md files** (markdown files)
   - Plan files (.agents/tasks/*.md)
   - Summary files (SUMMARY.md, README.md in task directories)
   - Documentation generated during workflows
   - Any markdown file created by workflows or agents

2. **Test files**
   - *.test.ts
   - *.test.tsx
   - *.spec.ts
   - *.spec.tsx
   - Test data files

3. **Task/Workflow artifacts** (.agents/tasks/ directory)
   - context.json
   - task.json
   - verdict.json
   - FEAT-*.json files
   - Any files in .agents/tasks/ subdirectories
   - These are temporary workflow artifacts

## ✅ BEFORE EVERY COMMIT

1. Check staged files: `git status`
2. Look for .md files in .agents/tasks/
3. Look for test files (*.test.*, *.spec.*)
4. Look for .agents/tasks/ directories
5. Remove them: `git reset HEAD <file>` or delete them
6. THEN commit

## 🔄 IF YOU ACCIDENTALLY COMMIT

1. `git reset HEAD~1` (undo commit)
2. Remove the .md/test/task files
3. Delete task directories in .agents/tasks/
4. Commit again without them

## 📝 WHY

- Markdown files are temporary planning artifacts
- Test files should not be in version control
- Task files are workflow-generated temporary data
- Keeps git history clean
- User has explicitly requested this multiple times

## 🎯 REMEMBER

**Check EVERY commit for .md, test, and .agents/tasks/ files before finalizing!**

**NEVER commit anything from .agents/tasks/ directory!**
