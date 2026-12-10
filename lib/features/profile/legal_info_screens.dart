import '../../l10n/l10n.dart';

import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../services/api/api_config.dart';
import '../../widgets/ui.dart';

const _privacyFromQuery = '/app/ho-so?muc=quyen-rieng-tu';

Future<void> openPrivacyPolicy(BuildContext context) =>
    Navigator.of(context).push<void>(
      MaterialPageRoute<void>(
        settings: const RouteSettings(name: '/profile/privacy-policy'),
        builder: (_) => const PrivacyPolicyScreen(),
      ),
    );

Future<void> openDataDeletionGuide(BuildContext context) =>
    Navigator.of(context).push<void>(
      MaterialPageRoute<void>(
        settings: const RouteSettings(name: '/profile/data-deletion'),
        builder: (_) => const DataDeletionGuideScreen(),
      ),
    );

Uri _publicLegalUri(String path) => Uri.base
    .resolve(ApiConfig.baseUrl)
    .resolveUri(
      Uri(path: path, queryParameters: const {'from': _privacyFromQuery}),
    );

class PrivacyPolicyScreen extends StatelessWidget {
  const PrivacyPolicyScreen({super.key});

  @override
  Widget build(BuildContext context) => AppPage(
    title: context.l10n.restPrivacyPolicy,
    contentMaxWidth: 780,
    child: AppCard(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _LegalSection(
            title: context.l10n.restDataSignVoiceProcesses,
            body: context
                .l10n
                .restSignVoiceNoLongerSupportsFacebookSignInExisting,
          ),
          const SizedBox(height: 16),
          _LegalSection(
            title: context.l10n.restPurposeAndProcessors,
            body: context.l10n.restDataIsUsedToAuthenticateYouProvideFeatures,
          ),
          const SizedBox(height: 16),
          _LegalSection(
            title: context.l10n.restCameraAndMicrophone,
            body: context.l10n.restTheAppRequestsPermissionOnlyWhenYouUse,
          ),
          const SizedBox(height: 16),
          _LegalSection(
            title: context.l10n.restGuestTrial,
            body: context.l10n.restGuestsCanBrowseThePublicCatalogAndTry,
          ),
          const SizedBox(height: 16),
          _LegalSection(
            title: context.l10n.restYourRightsAndDataDeletion,
            body: context.l10n.restYouCanDenyCameraMicrophoneAccessRevokeSign,
          ),
          const SizedBox(height: 16),
          IconTile(
            icon: Icons.help_outline,
            title: context.l10n.restViewDataDeletionInstructions,
            onTap: () => Navigator.of(context).pushReplacement<void, void>(
              MaterialPageRoute<void>(
                settings: const RouteSettings(name: '/profile/data-deletion'),
                builder: (_) => const DataDeletionGuideScreen(),
              ),
            ),
          ),
          const SizedBox(height: 8),
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton.icon(
              onPressed: () => launchUrl(
                _publicLegalUri('/privacy'),
                mode: LaunchMode.externalApplication,
              ),
              icon: const Icon(Icons.open_in_new, size: 18),
              label: Text(context.l10n.restOpenWebsite),
            ),
          ),
        ],
      ),
    ),
  );
}

class DataDeletionGuideScreen extends StatelessWidget {
  const DataDeletionGuideScreen({super.key});

  @override
  Widget build(BuildContext context) => AppPage(
    title: context.l10n.restDataDeletionInstructions,
    contentMaxWidth: 780,
    child: AppCard(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _LegalSection(
            title: context.l10n.restRequestPermanentDeletionInSignVoice,
            body: context.l10n.rest1SignInToTheSignVoiceAccountYou,
          ),
          const SizedBox(height: 16),
          _LegalSection(
            title: context.l10n.rest7DayWaitingPeriodAndCancellation,
            body: context.l10n.restOtherSessionsAreRevokedDuringThe7Day,
          ),
          const SizedBox(height: 16),
          _LegalSection(
            title: context.l10n.restDeletedDataAndSupport,
            body: context
                .l10n
                .restYourProfileSettingsSessionsConversationsFavoritesLookupHistory,
          ),
          const SizedBox(height: 16),
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton.icon(
              onPressed: () => launchUrl(
                _publicLegalUri('/data-deletion'),
                mode: LaunchMode.externalApplication,
              ),
              icon: const Icon(Icons.open_in_new, size: 18),
              label: Text(context.l10n.restOpenWebsite),
            ),
          ),
        ],
      ),
    ),
  );
}

class _LegalSection extends StatelessWidget {
  const _LegalSection({required this.title, required this.body});
  final String title;
  final String body;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Heading(title, size: 16),
      const SizedBox(height: 8),
      BodyText(body),
    ],
  );
}
