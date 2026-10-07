---
inclusion: auto
name: no-md-test-commits
description: Never commit markdown or test files to git
---

# CRITICAL RULE: Never Commit .md or Test Files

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

## ✅ BEFORE EVERY COMMIT

1. Check staged files: `git status`
2. Look for .md files in .agents/tasks/
3. Look for test files
4. Remove them: `git reset HEAD <file>` or delete them
5. THEN commit

## 🔄 IF YOU ACCIDENTALLY COMMIT

1. `git reset HEAD~1` (undo commit)
2. Remove the .md/test files
3. Commit again without them

## 📝 WHY

- Markdown files are temporary planning artifacts
- Test files should not be in version control
- Keeps git history clean
- User has explicitly requested this multiple times

## 🎯 REMEMBER

**Check EVERY commit for .md and test files before finalizing!**
