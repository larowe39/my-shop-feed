# Isolated app source review

This is a sanitized, manifest-verified subset of the exact offline source. It excludes environment files, private documentation, local artifacts, and Git history. Binary chunks are one gzip-compressed tar archive, verified by SHA-256 before safe extraction. Standard GitHub Actions jobs use synthetic fixtures and do not contact Staging or production or deploy anything. This is not a device or release build.
