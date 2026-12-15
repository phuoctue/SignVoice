import 'dart:async';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/core/app_route.dart';
import 'package:sign_voice/core/classroom_link.dart';
import 'package:sign_voice/features/classrooms/classroom_provider.dart';
import 'package:sign_voice/features/classrooms/classroom_service.dart';

import 'classroom_fixtures.dart';

class DelayedClassroom extends ClassroomService {
  final reads = <Completer<MyClassesPage>>[];
  final previews = <Completer<ClassPreview>>[];
  final write = Completer<void>();
  int accepts = 0;
  @override
  Future<void> accept(ClassPreview target, String alias, bool eligible) {
    accepts++;
    return write.future;
  }

  @override
  Future<MyClassesPage> list({String? cursor}) {
    final gate = Completer<MyClassesPage>();
    reads.add(gate);
    return gate.future;
  }

  @override
  Future<ClassPreview> preview(String code) {
    final gate = Completer<ClassPreview>();
    previews.add(gate);
    return gate.future;
  }
}

MyClassesPage pageWith(List<Map<String, dynamic>> items) =>
    MyClassesPage.decode({
      'items': items,
      'invitations': [],
      'nextCursor': null,
    });

void main() {
  test(
    'retry after leave on page two requests the failed first page once',
    () async {
      final fixture = ClassroomFixture()
        ..items = [myClassJson()]
        ..nextCursor = classId;
      addTearDown(fixture.api.dispose);
      final model = ClassroomProvider(fixture.service);
      addTearDown(model.dispose);
      await model.load();
      await model.load(next: true);
      fixture.failReads = true;
      expect(await model.leave(classId), isTrue);
      expect(model.loadError, isNotNull);
      fixture.failReads = false;
      fixture.items = [myClassJson()];
      await model.load();
      expect(
        fixture.calls
            .where((call) => call.method == 'GET')
            .map((call) => call.url.queryParameters['cursor'])
            .toList(),
        [null, classId, null, null],
      );
      expect(model.hasPrevious, isFalse);
      expect(model.page!.items, hasLength(1));
      expect(fixture.writes, hasLength(1));
    },
  );
  for (final previous in [false, true]) {
    test(
      'plain retry retains failed ${previous ? 'previous' : 'next'} destination',
      () async {
        final fixture = ClassroomFixture()..nextCursor = classId;
        addTearDown(fixture.api.dispose);
        final model = ClassroomProvider(fixture.service);
        addTearDown(model.dispose);
        await model.load();
        if (previous) await model.load(next: true);
        fixture.failReads = true;
        await model.load(next: !previous, previous: previous);
        expect(model.loadError, isNotNull);
        expect(model.hasPrevious, previous);
        fixture.failReads = false;
        await model.load();
        expect(
          fixture.calls.last.url.queryParameters['cursor'],
          previous ? null : classId,
        );
        expect(model.hasPrevious, !previous);
        expect(model.loadError, isNull);
        expect(fixture.writes, isEmpty);
      },
    );
  }
  for (final id in [null, '', 'invalid', 123]) {
    test(
      'invalid invitation ID $id fails the list without allowing writes',
      () async {
        final fixture = ClassroomFixture()
          ..invitations = [
            {...classPreviewJson(), 'id': ?id},
          ];
        addTearDown(fixture.api.dispose);
        final model = ClassroomProvider(fixture.service);
        addTearDown(model.dispose);
        await model.load();
        expect(model.loadError, isA<FormatException>());
        expect(model.page, isNull);
        expect(await model.accept('An', true), isFalse);
        expect(fixture.writes, isEmpty);
      },
    );
  }
  test('duplicate consent is blocked and an old write cannot refresh a new account', () async {
    final service = DelayedClassroom();
    final model = ClassroomProvider(service);
    addTearDown(model.dispose);
    model.review(ClassPreview.decode(classPreviewJson(), code: 'ABCD-2345'));
    final first = model.accept('An', true);
    expect(await model.accept('An', true), isFalse);
    expect(service.accepts, 1);
    model.clear();
    service.write.complete();
    expect(await first, isFalse);
    expect(service.reads, isEmpty);
    expect(model.page, isNull);
  });
  test(
    'consent version mismatch drops obsolete consent and refreshes the list',
    () async {
      final fixture = ClassroomFixture()
        ..failPath = '/classes/join'
        ..failureCode = 'CONSENT_VERSION_MISMATCH';
      addTearDown(fixture.api.dispose);
      final model = ClassroomProvider(fixture.service);
      addTearDown(model.dispose);
      await model.preview('ABCD-2345');
      expect(await model.accept('An', true), isFalse);
      expect(model.target, isNull);
      expect(model.actionError, isNotNull);
      expect(model.page, isNotNull);
      expect(model.busy, isFalse);
    },
  );
  test(
    'alias validation matches web, trims and rejects controls, email and URL',
    () {
      for (final name in ['An', ' Tên trong lớp ', 'a' * 40]) {
        expect(validClassAlias(name), isTrue, reason: name);
      }
      for (final name in [
        '',
        '  ',
        'a' * 41,
        'a@b',
        'HTTPx',
        'a\u0000b',
        'a\u0085b',
        'a\nb',
      ]) {
        expect(validClassAlias(name), isFalse, reason: name);
      }
    },
  );
  test(
    'pasted QR link extracts code without navigating or granting consent',
    () {
      expect(classCodeFromInput(' ABCD-2345 '), 'ABCD-2345');
      expect(
        classCodeFromInput(
          'https://test.example/app/lop-cua-toi?code=ABCD-2345',
        ),
        'ABCD-2345',
      );
      expect(
        classCodeFromInput('/en/app/lop-cua-toi?code=ABCD-2345'),
        'ABCD-2345',
      );
      for (final value in [
        '',
        'a' * 25,
        'https://test.example/admin?code=A',
        '/app/lop-cua-toi',
        '/app/lop-cua-toi?code=A&code=B',
        '/app/lop-cua-toi?code=%FF',
      ]) {
        expect(classCodeFromInput(value), isNull);
      }
    },
  );
  test(
    'internal classroom route retains code and rejects external/extra targets',
    () {
      const path = '/app/lop-cua-toi?code=ABCD-2345';
      expect(AppRoute.parse(path).screenId, path);
      expect(validatedClassroomRoute(path), path);
      expect(validatedClassroomRoute('/app/lop-cua-toi'), '/app/lop-cua-toi');
      for (final value in [
        'https://other.test$path',
        '//evil.test$path',
        '$path&code=B',
        '$path#x',
        '$path&consent=true',
        '/app/lop-cua-toi?code=%00',
      ]) {
        expect(validatedClassroomRoute(value), isNull);
      }
      expect(AppRoute.parse('/app/lop-cua-toi/extra').known, isFalse);
    },
  );
  test('preview is read-only; joins use exact version and explicit consent payload', () async {
    final fixture = ClassroomFixture();
    addTearDown(fixture.api.dispose);
    final target = await fixture.service.preview('ABCD-2345');
    expect(fixture.writes, isEmpty);
    expect(target.version, classVersion);
    await expectLater(
      fixture.service.accept(target, 'An', false),
      throwsException,
    );
    await expectLater(
      fixture.service.accept(target, 'a@b', true),
      throwsException,
    );
    expect(fixture.writes, isEmpty);
    await fixture.service.accept(target, ' An ', true);
    expect(jsonDecode(fixture.writes.single.body), {
      'code': 'ABCD-2345',
      'classAlias': 'An',
      'eligibilityConfirmed': true,
      'consentVersion': classVersion,
    });
    final page = await fixture.service.list();
    expect(page.items.single.state, 'PENDING');
  });
  test('invitation accept, decline, renewal, alias removal and withdrawal endpoints', () async {
    final fixture = ClassroomFixture();
    addTearDown(fixture.api.dispose);
    final invite = ClassPreview.decode({
      ...classPreviewJson(),
      'id': invitationId,
    });
    await fixture.service.accept(invite, 'An', true);
    expect(
      fixture.writes.last.url.path,
      endsWith('/class-invitations/$invitationId/accept'),
    );
    expect(jsonDecode(fixture.writes.last.body), isNot(contains('code')));
    final item = (await fixture.service.list()).items.single;
    await fixture.service.accept(item.renewal, '', true);
    expect(jsonDecode(fixture.writes.last.body), {
      'consentVersion': classVersion,
      'eligibilityConfirmed': true,
    });
    await fixture.service.alias(classId, null);
    expect(jsonDecode(fixture.writes.last.body), {'classAlias': null});
    await fixture.service.decline(invitationId);
    expect(fixture.writes.last.url.path, endsWith('/$invitationId/decline'));
    await fixture.service.leave(classId);
    expect(fixture.writes.last.method, 'DELETE');
    expect((await fixture.service.list()).items, isEmpty);
  });
  test('malformed DTOs fail closed', () {
    expect(
      () => MyClassesPage.decode({'items': [], 'invitations': 'bad'}),
      throwsFormatException,
    );
    expect(
      () => MyClass.decode({...myClassJson(), 'state': 'REMOVED'}),
      throwsFormatException,
    );
    expect(
      () => ClassPreview.decode({...classPreviewJson(), 'consent': {}}),
      throwsFormatException,
    );
  });
  test('provider exposes errors, retries and does not confuse them with empty state', () async {
    final fixture = ClassroomFixture()..failReads = true;
    addTearDown(fixture.api.dispose);
    final provider = ClassroomProvider(fixture.service);
    addTearDown(provider.dispose);
    await provider.load();
    expect(provider.page, isNull);
    expect(provider.loadError, isNotNull);
    fixture.failReads = false;
    await provider.load();
    expect(provider.page!.items, isEmpty);
    expect(provider.loadError, isNull);
    fixture.failPath = '/preview';
    await provider.preview('bad');
    expect(provider.actionError, isNotNull);
    expect(provider.busy, isFalse);
  });
  test('changing account discards old list and preview responses', () async {
    final service = DelayedClassroom();
    final model = ClassroomProvider(service);
    addTearDown(model.dispose);
    final old = model.load();
    model.clear();
    final fresh = model.load();
    service.reads[1].complete(pageWith([]));
    await fresh;
    service.reads[0].complete(pageWith([myClassJson()]));
    await old;
    expect(model.page!.items, isEmpty);
    final pending = model.preview('ABCD-2345');
    model.clear();
    service.previews.single.complete(ClassPreview.decode(classPreviewJson()));
    await pending;
    expect(model.target, isNull);
    expect(model.busy, isFalse);
  });
  test(
    'editing or cancelling preview prevents a late result reopening consent',
    () async {
      final service = DelayedClassroom();
      final provider = ClassroomProvider(service);
      addTearDown(provider.dispose);
      final pending = provider.preview('ABCD-2345');
      provider.cancelPreview();
      service.previews.single.complete(ClassPreview.decode(classPreviewJson()));
      await pending;
      expect(provider.target, isNull);
      expect(provider.busy, isFalse);
    },
  );
  test('successful write with failed refresh stays successful and exposes refresh error', () async {
    final fixture = ClassroomFixture()..items = [myClassJson()];
    addTearDown(fixture.api.dispose);
    final model = ClassroomProvider(fixture.service);
    addTearDown(model.dispose);
    await model.load();
    fixture.failReads = true;
    expect(await model.leave(classId), isTrue);
    expect(model.loadError, isNotNull);
    expect(model.actionError, isNull);
    expect(fixture.writes, hasLength(1));
  });
  test(
    'pagination sends cursor and retains previous page position after failure',
    () async {
      final fixture = ClassroomFixture()..nextCursor = invitationId;
      addTearDown(fixture.api.dispose);
      final model = ClassroomProvider(fixture.service);
      addTearDown(model.dispose);
      await model.load();
      await model.load(next: true);
      expect(fixture.calls.last.url.queryParameters['cursor'], invitationId);
      expect(model.hasPrevious, isTrue);
      fixture.failReads = true;
      await model.load(previous: true);
      expect(model.hasPrevious, isTrue);
      fixture.failReads = false;
      await model.load(previous: true);
      expect(model.hasPrevious, isFalse);
      expect(fixture.calls.last.url.queryParameters['cursor'], isNull);
    },
  );
}
