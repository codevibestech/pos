# @pos/payments — portable payment presentation

Read root CLAUDE.md and docs/shared-code.md. This package owns pure UPI URI and
QR presentation used by the API and clients. Reuse @pos/contracts validators;
never add app-local copies. No environment, network, clocks, filesystem, Node,
browser, React or native APIs at runtime. Runtime code must remain portable.

Static UPI codes contain only the validated payee address, escaped payee name,
and INR currency. They never include an amount, invoice reference or transaction
status. A generated code does not verify the VPA, bank-account ownership, a PSP
registration or receipt of a payment. Do not add money calculations or payment
execution here. Financial calculation belongs in @pos/domain.

qrcode-generator performs the actual QR encoding. Keep the four-module quiet
zone and opaque white background when rendering SVG. All SVG markup is generated
from numeric matrix coordinates, never interpolated user text. Tests decode the
rendered matrix through the independent jsqr decoder, including Unicode names
and boundary-sized input; run test/typecheck after changes.

URI parameter reference:
https://developers.google.com/pay/india/api/android/in-app-payments

This reference documents generic UPI intent parameters; it does not establish
provider support, merchant eligibility, PSP validation or collection capability.
