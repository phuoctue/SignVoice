import 'dart:js_interop';

@JS('signvoiceFinishLogout')
external JSFunction? get _finishLogout;

void finishBrowserLogout() {
  _finishLogout?.callAsFunction();
}
