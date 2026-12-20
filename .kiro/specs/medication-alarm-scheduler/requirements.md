# Requirements Document

## Introduction

The Medication Alarm Scheduler is a Python backend feature for the Aerion asthma-care application. Patients register their medicines and inhalers together with one or more daily intake times and the medicine's expiry date. The backend creates scheduled alarms using Amazon EventBridge Scheduler and delivers reminder notifications to the patient's device through a push notification service (Firebase Cloud Messaging HTTP v1), ready to be consumed by the upcoming React Native application.

This iteration is backend-only and intentionally database-free. All configuration is supplied through environment variables, and the system holds no persistent medication state beyond the schedules created in Amazon EventBridge Scheduler. Any existing database linking or integration code encountered in the workspace SHALL be removed in this iteration.

The feature is implemented primarily in the existing files `aerion_quick_api.py` (FastAPI backend) and `medication_scheduler.py` (notification dispatcher invoked by AWS Lambda).

## Glossary

- **Medication_API**: The FastAPI application defined in `aerion_quick_api.py` that exposes HTTP endpoints for registering medications and managing alarms.
- **Notification_Dispatcher**: The AWS Lambda handler defined in `medication_scheduler.py` that receives an alarm event and sends a push notification to the patient's device.
- **Alarm_Scheduler**: The Amazon EventBridge Scheduler service that triggers alarms at patient-specified times.
- **Push_Notification_Service**: Firebase Cloud Messaging (FCM) HTTP v1 API used to deliver notifications to a registered device.
- **Medication**: A medicine or inhaler registered by a patient, described by name, dosage, intake times, expiry date, timezone, and FCM device token.
- **Intake_Time**: A time of day in HH:MM (24-hour) format at which a daily medication reminder alarm fires.
- **Expiry_Date**: the calendar date on which the Medication expires; daily alarms stop after this date.
- **Device_Token**: The FCM registration token identifying the patient's device for push notification delivery.
- **Schedule**: A single EventBridge Scheduler entry (daily dose alarm or one-time expiry alarm) created for a Medication.

## Requirements

### Requirement 1: Medication Registration

**User Story:** As a patient, I want to register a medicine or inhaler with its dosage, daily intake times, expiry date, timezone, and device token, so that the app can create my reminder alarms.

#### Acceptance Criteria

1. WHEN a registration request containing a Medication_Name of 1 to 100 characters, a Dosage of 1 to 100 characters, between 1 and 12 Intake_Time values, an Expiry_Date in YYYY-MM-DD format that is not earlier than the current date in the submitted timezone, a valid IANA timezone name, and a Device_Token of at least 20 characters is submitted, THE Medication_API SHALL accept the request and create one reminder Schedule for each Intake_Time plus one expiry reminder Schedule for the Medication.
2. WHEN a registration request contains an Intake_Time that does not match the HH:MM 24-hour format with zero-padded hours from 00 through 23 and zero-padded minutes from 00 through 59, THE Medication_API SHALL reject the request with a validation error naming the offending time value.
3. WHEN a registration request contains two or more identical Intake_Time values, THE Medication_API SHALL reject the entire request with a validation error indicating that duplicate intake times are not allowed.
4. WHEN a registration request contains an Expiry_Date that is a parseable YYYY-MM-DD date but is earlier than the current date in the submitted timezone, THE Medication_API SHALL reject the request with a validation error indicating that the expiry date is in the past.
5. WHEN a registration request contains a Device_Token whose length after removal of leading and trailing whitespace is less than 20 characters, or a timezone name that cannot be resolved to an IANA timezone, THE Medication_API SHALL reject the request with a validation error naming the offending field.
6. WHEN a registration request is accepted, THE Medication_API SHALL create the Schedules in ascending time-of-day order of the submitted Intake_Time values and return the reminder identifier together with the created Schedule names, where the number of returned Schedule names equals the number of submitted Intake_Time values plus one expiry Schedule.
7. IF a registration request contains a Medication_Name or Dosage that is empty, whitespace-only, or longer than 100 characters, THEN THE Medication_API SHALL reject the request with a validation error naming the offending field.
8. IF a registration request contains zero Intake_Time values or more than 12 Intake_Time values, THEN THE Medication_API SHALL reject the request with a validation error indicating that between 1 and 12 intake times are required.
9. IF Schedule creation fails after a registration request passes validation, THEN THE Medication_API SHALL delete every Schedule already created for that request and respond with an error indicating that alarm creation failed, without returning a reminder identifier.

### Requirement 2: Daily Intake Alarms

**User Story:** As a patient, I want an alarm every day at each of my medication's intake times, so that I never miss a dose.

#### Acceptance Criteria

1. WHEN a Medication registration containing 1 to 12 Intake_Times, each expressed as a 24-hour HH:MM string with no duplicates, a valid IANA timezone identifier, and an Expiry_Date not earlier than the current date in the Medication's timezone, is accepted, THE Medication_API SHALL create exactly one recurring Alarm_Scheduler dose Schedule per Intake_Time, expressed as a daily cron expression whose minute and hour components are derived from that Intake_Time and whose timezone is the Medication's timezone.
2. WHEN daily dose Schedules are created for a Medication, THE Medication_API SHALL set each Schedule's end date to 23:59:59 on the Expiry_Date in the Medication's timezone converted to UTC, so that no dose alarm fires after the Expiry_Date has passed.
3. WHEN the Alarm_Scheduler triggers a dose Schedule, THE Notification_Dispatcher SHALL send a push notification through the Push_Notification_Service whose content identifies the medication name and the dosage for the scheduled Intake_Time, and whose payload references the Medication identifier, the medication name, the dosage, the scheduled Intake_Time, and the patient's device registration token.
4. IF a Medication registration contains an Intake_Time that is not a 24-hour HH:MM string, a duplicate Intake_Time, more than 12 Intake_Times, an unrecognized timezone identifier, an Expiry_Date earlier than the current date in the Medication's timezone, or a device registration token shorter than 20 characters, THEN THE Medication_API SHALL reject the registration with an error response indicating the rejected field and SHALL create zero Alarm_Scheduler Schedules for that registration.
5. IF Alarm_Scheduler Schedule creation fails after one or more dose Schedules for a Medication registration have already been created, THEN THE Medication_API SHALL delete every Schedule created for that registration, return an error response indicating that scheduling failed, and leave no partial set of dose Schedules active.
6. IF the Notification_Dispatcher receives a triggered dose Schedule payload without a patient device registration token, or the Push_Notification_Service rejects or fails to deliver the push notification, THEN THE Notification_Dispatcher SHALL report an error indicating the delivery failure for that dose and SHALL NOT report the dose notification as successfully delivered.

### Requirement 3: Medicine Expiry Alarm

**User Story:** As a patient, I want to be notified on the day my medicine expires, so that I can replace it before continuing use.

#### Acceptance Criteria

1. WHEN a Medication registration is accepted, THE Medication_API SHALL create exactly one one-time expiry Schedule that fires at 09:00 local time on the Expiry_Date, where local time is computed using the IANA timezone identifier submitted with the registration.
2. WHEN the Expiry_Date is the current date and 09:00 local time has been reached or has already passed, THE Medication_API SHALL set the expiry Schedule trigger time to two minutes after the current local time.
3. WHEN the expiry Schedule is created, THE Medication_API SHALL configure it to delete itself after completion and SHALL return the expiry alarm trigger time as a timezone-aware timestamp in the registration response.
4. WHEN the expiry Schedule triggers, THE Notification_Dispatcher SHALL send a push notification to the device identified by the Medication's Device_Token stating that the medication, identified by name, expires on that day.
5. IF a registration request contains an Expiry_Date earlier than the current date in the Medication's timezone, THEN THE Medication_API SHALL reject the request with a validation error and SHALL create no Schedule for that request.
6. IF expiry Schedule creation fails after one or more Schedules have already been created for the registration, THEN THE Medication_API SHALL delete every already-created Schedule before returning the error response.
7. IF the Notification_Dispatcher fails to deliver the expiry notification, THEN THE Notification_Dispatcher SHALL report an error indicating the delivery failure for that alarm and SHALL NOT report the expiry notification as successfully delivered.

### Requirement 4: Test Alarm

**User Story:** As a patient, I want to trigger a one-time test alarm on demand, so that I can confirm notifications reach my device before relying on the system.

#### Acceptance Criteria

1. WHEN a test alarm request containing a medication name (1 to 100 characters), a dosage (1 to 100 characters), a valid timezone identifier, and a Device_Token (minimum 20 characters) is submitted to the Medication_API, THE Medication_API SHALL create a one-time Schedule whose trigger time is exactly 2 minutes after the request submission time computed in the submitted timezone, with the flexible time window disabled so the Schedule fires only at its scheduled trigger time, and SHALL configure the Schedule for automatic deletion immediately after it fires.
2. WHEN a test alarm request is accepted, THE Medication_API SHALL return a confirmation response containing a unique Schedule name and the expected local trigger time for the test alarm.
3. WHEN the test Schedule triggers, THE Notification_Dispatcher SHALL send a push notification through the Push_Notification_Service to the device identified by the Device_Token, with a title identifying the notification as a test, a body including the submitted medication name and dosage, and high delivery priority on Android devices.
4. IF a test alarm request contains a missing or invalid field, an out-of-bound field length, or a timezone identifier that is not a recognized timezone, THEN THE Medication_API SHALL reject the request with a validation error indicating the invalid field and SHALL NOT create any Schedule.
5. IF the Medication_API cannot create the test Schedule due to a scheduling service failure, THEN THE Medication_API SHALL return an error response indicating that schedule creation failed and SHALL NOT report the test alarm as created.
6. IF the Notification_Dispatcher receives a triggered test Schedule payload whose Device_Token is missing or whose notification type is unrecognized, THEN THE Notification_Dispatcher SHALL raise an error indication for that payload and SHALL NOT send any push notification through the Push_Notification_Service.

### Requirement 5: Alarm Cancellation

**User Story:** As a patient, I want to cancel the alarms of a medication I no longer take, so that my device stops receiving its reminders.

#### Acceptance Criteria

1. WHEN a cancellation request containing a non-empty list of Schedule names is submitted, THE Medication_API SHALL attempt deletion of each named Schedule from the Alarm_Scheduler and return a single response containing one list of Schedule names that were deleted and one list of Schedule names that were not found, where a name appearing multiple times in the request is reported at most once in either list.
2. WHEN a cancellation request contains an empty list of Schedule names, or a Schedule name that is an empty or blank string, THEN THE Medication_API SHALL reject the request with a validation error and SHALL delete no Schedules for that request.
3. WHEN a deletion attempt fails for a reason other than the Schedule not existing, THEN THE Medication_API SHALL return a scheduling-failure error response describing the failure, and every Schedule already deleted for that request SHALL remain deleted.
4. WHEN a cancellation response reports a Schedule name as deleted, THE Alarm_Scheduler SHALL contain no remaining Schedule with that name in its schedule group, so that no further alarms fire for that Schedule.

### Requirement 6: Partial Failure Rollback

**User Story:** As a patient, I want a failed registration to leave no orphaned alarms behind, so that my device only receives notifications for fully registered medications.

#### Acceptance Criteria

1. IF Schedule creation fails for any intake-time alarm or for the Medication's expiry alarm during a registration request that has already passed request validation, THEN THE Medication_API SHALL delete every Schedule already created for that registration, including every intake-time alarm Schedule and the expiry alarm Schedule (at most 12 intake-time alarm Schedules plus 1 expiry alarm Schedule), before returning an error response indicating the scheduling failure.
2. WHEN the Medication_API performs a rollback, THEN THE Medication_API SHALL attempt deletion of every Schedule already created for that registration even if an individual deletion attempt fails, SHALL make at most 1 deletion attempt per created Schedule, and SHALL complete all remaining deletion attempts for the other created Schedules before returning the error response.
3. WHEN the Medication_API returns the error response for a failed registration, THEN THE Medication_API SHALL report the original scheduling error together with the count of Schedules successfully deleted and the count of Schedule deletions that failed during rollback.
4. IF a registration request fails request validation before any Schedule is created, THEN THE Medication_API SHALL return a validation error response and SHALL NOT create any Schedule and SHALL NOT perform any deletion.

### Requirement 7: Push Notification Delivery Abstraction

**User Story:** As a developer, I want medication alarm events delivered through a notification abstraction with FCM as the initial provider, so that the React Native app can receive alarms and the delivery provider can later be swapped without changing alarm scheduling.

#### Acceptance Criteria

1. WHEN the Notification_Dispatcher receives an alarm event with notification type "medication", "expiry", or "test", THE Notification_Dispatcher SHALL compose a distinct notification title and body for each type, using the medication name and dosage supplied in the event and default placeholder values when either field is absent, and SHALL send the notification through the Push_Notification_Service in a single delivery request that includes a data payload carrying the notification type, the medication identifier, and the medication name.
2. WHEN the Notification_Dispatcher receives an alarm event whose notification type is absent, empty, or an unsupported value, THE Notification_Dispatcher SHALL raise a descriptive error naming the unsupported value and SHALL NOT send any delivery request.
3. WHEN the Notification_Dispatcher receives an alarm event whose Device_Token is absent, empty, or whitespace-only, THE Notification_Dispatcher SHALL raise a descriptive error before composing the notification, contacting any delivery provider, or reading credentials.
4. WHEN the Push_Notification_Service returns a non-success HTTP status, THE Notification_Dispatcher SHALL raise an error containing the HTTP status code and the response body when the body is available.
5. WHEN the delivery request to the Push_Notification_Service fails or does not complete within 15 seconds, THE Notification_Dispatcher SHALL raise an error indicating the delivery failure or timeout and SHALL NOT report the notification as delivered.
6. THE Notification_Dispatcher SHALL obtain its Firebase credentials exclusively from environment variables (service account JSON and project ID) and SHALL NOT contain credential values in source code, committed files, or logs.
7. IF the Firebase service account JSON or the Firebase project ID environment variable is unset, empty, or unparseable, THEN THE Notification_Dispatcher SHALL raise a descriptive error identifying the missing or invalid configuration before attempting any delivery.
8. WHEN a notification is delivered successfully, THE Notification_Dispatcher SHALL return a result containing a success indication, the notification type, and the delivery provider name.
9. WHERE the Push_Notification_Service provider is replaced with an alternative push notification provider, THE Notification_Dispatcher SHALL deliver all three notification types through the alternative provider, and the Medication_API alarm scheduling behavior SHALL remain unchanged because scheduling code invokes only a provider-agnostic dispatch operation.

### Requirement 8: Backend-Only, Database-Free Operation

**User Story:** As a developer, I want the alarm backend to run without any database integration, so that scheduling and notification behaviour can be delivered and tested before persistence is added.

#### Acceptance Criteria

1. THE Medication_API SHALL contain no database connection, database client, or object-relational mapping component in its delivered runtime code, and no Medication data SHALL be stored between requests other than the alarm schedules created in AWS EventBridge Scheduler.
2. WHEN the Medication_API creates an alarm, all Medication data needed for that alarm (medication name, dosage, intake times, expiry date, timezone, and FCM registration token) SHALL be supplied entirely within the same HTTP request body.
3. WHEN the implementation encounters existing code that links to or integrates with a database, THE Medication_API SHALL exclude that code from this iteration and report the removal in the iteration delivery notes by listing each removed database-linking code item.
4. THE Medication_API and Notification_Dispatcher SHALL read AWS region (AWS_REGION), reminder Lambda ARN (REMINDER_LAMBDA_ARN), scheduler role ARN (SCHEDULER_ROLE_ARN), schedule group (SCHEDULE_GROUP), Firebase project ID (FIREBASE_PROJECT_ID), and Firebase service account JSON (FIREBASE_SERVICE_ACCOUNT_JSON) from environment variables, where only AWS region and schedule group have documented default values and the remaining values have no defaults and must be supplied, and the environment variable names and their defaults SHALL be listed in the project's configuration documentation.
5. WHEN a request that creates or cancels medication alarms is received while REMINDER_LAMBDA_ARN or SCHEDULER_ROLE_ARN is unset, empty, or contains placeholder text, THEN THE Medication_API SHALL reject that request with an error response identifying each missing or placeholder configuration value and SHALL create no Schedule in the Alarm_Scheduler.
6. IF an alarm-creating request omits any required Medication field (medication name of 1 to 100 characters, dosage of 1 to 100 characters, at least 1 and at most 12 intake times in 24-hour HH:MM format with no duplicates, an expiry date, or an FCM registration token of at least 20 characters) or supplies an unknown timezone or an expiry date earlier than the request date, THEN THE Medication_API SHALL reject the request with an error response identifying the invalid or missing field and SHALL create no Alarm_Scheduler Schedule.
7. IF Alarm_Scheduler Schedule creation fails after one or more Schedules for the request have already been created, THEN THE Medication_API SHALL delete every Schedule already created for that request, return an error response indicating the scheduling failure, and leave no partial alarm set behind.
8. IF FIREBASE_PROJECT_ID or FIREBASE_SERVICE_ACCOUNT_JSON is unset, empty, or unparseable, or the Device_Token is absent from the invoked alarm event, or a push notification delivery attempt fails or does not complete within 15 seconds, THEN THE Notification_Dispatcher SHALL fail that alarm dispatch with an error indication identifying the missing configuration value, the missing token, or the failed notification delivery.

### Requirement 9: Mobile-Friendly API Surface

**User Story:** As a React Native developer, I want well-defined HTTP endpoints with JSON responses and a health check, so that I can integrate the alarm backend into the mobile app.

#### Acceptance Criteria

1. WHEN a request is made to the health endpoint without authentication credentials and while AWS configuration is absent, THE Medication_API SHALL return an HTTP 200 response with a JSON body containing a status value indicating the service is operational and an identifier naming the service, and SHALL NOT perform AWS configuration checks or return an error caused by missing AWS or Firebase configuration.
2. THE Medication_API SHALL return a JSON body for every response of every endpoint, and every error response body SHALL include a non-empty, human-readable detail message suitable for display in a mobile app.
3. WHEN any endpoint raises a validation error, including an expiry date in the past or an empty list of Schedule names, THEN THE Medication_API SHALL return HTTP 400 with a detail message stating the rejected input; WHEN any endpoint detects missing AWS or Firebase configuration, THEN THE Medication_API SHALL return HTTP 500 with a detail message identifying the missing configuration item; WHEN any EventBridge scheduling, schedule deletion, or notification-dispatch operation fails, THEN THE Medication_API SHALL return HTTP 502 with a detail message indicating the failed operation.
4. WHEN the registration endpoint succeeds for a request containing N intake times and one expiry date, THEN THE Medication_API SHALL return a JSON body containing a success indicator, a unique reminder identifier, the list of created Schedule names with exactly N plus 1 entries (one per intake time plus one expiry alarm), a daily dose alarm count equal to N, and the expiry alarm trigger time as a timezone-aware ISO 8601 timestamp, so that the React Native app can store them for later cancellation.
5. IF Schedule creation fails after one or more Schedule names have already been created for a registration request, THEN THE Medication_API SHALL delete every already-created Schedule before returning the HTTP 502 error response, leaving no partially created alarm set.
6. WHEN the cancellation endpoint is called with a non-empty list of Schedule names, THEN THE Medication_API SHALL return a JSON body listing the Schedule names that were successfully deleted and the Schedule names that were not found.
7. IF the cancellation endpoint is called with an empty list of Schedule names, THEN THE Medication_API SHALL return HTTP 400 with a detail message indicating that Schedule names are required.
