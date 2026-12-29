# Security policy

## Supported versions

Only the [latest release](https://github.com/nicoflbr/Setwright/releases/latest) gets fixes.

## Reporting a vulnerability

Please **do not open a public issue**. Report it privately through GitHub: [Report a vulnerability](https://github.com/nicoflbr/Setwright/security/advisories/new). You will get an answer as soon as possible, usually within a week.

Especially interesting:

- the local server (`127.0.0.1`) being reachable or abusable from another device or from a web page,
- the phone connection answering without its key, or giving access to more than the running workout and the story image of the last one,
- phone sharing giving away anything but the one image, or staying open for longer than ten minutes,
- the update accepting a file that is not from this project's GitHub releases, or running one that does not match its SHA-256,
- plan or log files that make Setwright run or overwrite something unexpected.
