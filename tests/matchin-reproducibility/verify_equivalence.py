#!/usr/bin/env python3
"""Verify the documented statement equivalences from the modular Matchin build."""

from verify_membership import verify

if __name__ == "__main__":
    verify("equivalence_cases.js")
