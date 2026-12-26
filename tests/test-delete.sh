#!/bin/bash
set -euo pipefail

# Test script for delete mode functionality

echo "🧪 Testing gh-pull-all delete mode..."

# Create a test directory
TEST_DIR="/tmp/gh-pull-all-test"
rm -rf "$TEST_DIR"
mkdir -p "$TEST_DIR"

echo "📁 Created test directory: $TEST_DIR"

# Create some fake repositories
for i in 1 2 3; do
  REPO_DIR="$TEST_DIR/test-repo-$i"
  mkdir -p "$REPO_DIR"
  git -C "$REPO_DIR" init
  echo "Test content $i" > "$REPO_DIR/file$i.txt"
  git -C "$REPO_DIR" add .
  git -C "$REPO_DIR" commit -m "Initial commit"
  echo "✅ Created test repository: test-repo-$i"
done

# Create a repo with uncommitted changes
UNCOMMITTED_REPO="$TEST_DIR/test-repo-uncommitted"
mkdir -p "$UNCOMMITTED_REPO"
git -C "$UNCOMMITTED_REPO" init
echo "Initial content" > "$UNCOMMITTED_REPO/file.txt"
git -C "$UNCOMMITTED_REPO" add .
git -C "$UNCOMMITTED_REPO" commit -m "Initial commit"
echo "Modified content" > "$UNCOMMITTED_REPO/file.txt"
echo "✅ Created repository with uncommitted changes: test-repo-uncommitted"

# Create a non-git directory
NON_GIT_DIR="$TEST_DIR/not-a-repo"
mkdir -p "$NON_GIT_DIR"
echo "Not a git repo" > "$NON_GIT_DIR/file.txt"
echo "✅ Created non-git directory: not-a-repo"

echo ""
echo "📊 Test directory structure:"
ls -la "$TEST_DIR"

echo ""
echo "🔍 Checking uncommitted changes in test-repo-uncommitted:"
git -C "$UNCOMMITTED_REPO" status --short

echo ""
echo "⚠️  This test script sets up test repositories in $TEST_DIR"
echo "Run the following command to test delete mode:"
echo ""
echo "node gh-pull-all.mjs --user test --delete --dir $TEST_DIR"
echo ""
echo "Expected behavior:"
echo "  - test-repo-1, test-repo-2, test-repo-3: Should be deleted"
echo "  - test-repo-uncommitted: Should be skipped (has uncommitted changes)"
echo "  - not-a-repo: Should be skipped (not a git repository)"