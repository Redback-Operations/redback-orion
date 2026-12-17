# Job Lifecycle & Recovery Implementation

## What Was Done

This implementation adds proper job lifecycle management to handle when videos are being processed by two services (Player Tracking and Crowd Monitoring). It tracks what's happening at every stage and handles failures gracefully.

---

## The Job States

When you upload a video, it goes through 4 possible states:

| State | What It Means | Progress |
|-------|---------------|----------|
| **processing** | Both services are still working on the video | (calculating) |
| **done** | Both services finished successfully | 100% |
| **partial** | One service succeeded, one failed | 75% |
| **failed** | Both services failed | 0% |

---

## How It Works

### 1. **During Processing**
- When a video is uploading and processing, we calculate how long it's been running
- If it's been running for more than 30 minutes, we mark it as "stuck" and alert the system

### 2. **When Both Services Succeed**
- Job status → `done` (100% complete)
- Both player tracking results and crowd results are stored
- Frontend displays the full analysis

### 3. **When One Service Fails**
- Job status → `partial` (75% complete)
- Whichever results exist are saved (e.g., just player tracking)
- Frontend shows what we have and offers a "Retry" button to try the failed service again

### 4. **When Both Services Fail**
- Job status → `failed` (0% complete)
- Error message is stored
- Frontend shows an error message
- User needs to upload again

### 5. **Retry Logic**
- If status is `partial`, you can retry just the failed service
- If the retry succeeds, job becomes `done`
- If the retry fails, job stays `partial` or becomes `failed` (depending on how many services are still failing)

---

## What Gets Stored With Each Job

Every job tracks:
- `status` - current state (processing, done, partial, failed)
- `progress` - how complete it is (0%, 75%, or 100%)
- `player_result` - results from Player Tracking service (or null if failed)
- `crowd_result` - results from Crowd Monitoring service (or null if failed)
- `failure_reason` - what went wrong (if anything failed)
- `started_at` - when processing started
- `completed_at` - when processing finished
- `retry_count` - how many times we've tried to retry

---

## Test Results

All tests pass

```
24/24 tests passing in test_job_manager.py

PASS - Detecting which services failed
PASS - Tracking processing duration (while still processing)
PASS - Calculating job health (healthy, needs_retry, stuck, etc)
PASS - Marking jobs as complete/partial/failed correctly
PASS - Handling one-service failure (Player fails, Crowd succeeds)
PASS - Handling one-service failure (Crowd fails, Player succeeds)
PASS - Handling both-service failure
PASS - Retry scenarios (retry player only, retry crowd only, retry both)
PASS - Ensuring failed jobs are marked as failed, not partial
PASS - Preventing stuck jobs from causing timeouts
```

---

## Failure Scenarios We Handle

### **Scenario 1: Player service crashes**
- Crowd Monitoring finishes and stores results
- Job marked as `partial`
- User can retry Player Tracking
- If retry succeeds → job becomes `done`
- If retry fails → job stays `partial` with error message

### **Scenario 2: Crowd service crashes**
- Player Tracking finishes and stores results
- Job marked as `partial`
- User can retry Crowd Monitoring
- If retry succeeds → job becomes `done`
- If retry fails → job stays `partial` with error message

### **Scenario 3: Both services crash**
- Nothing useful gets stored
- Job marked as `failed`
- No retry option (both are broken)
- User must upload the video again

### **Scenario 4: Job stuck for 30+ minutes**
- If a job hasn't moved from "processing" in 30 minutes
- System marks it as stuck
- Alert system notices and can take action (email admin, etc)

---

## Code Changes

**Three new/enhanced functions in `app/services/job_manager.py`:**

1. **`get_processing_time(job)`**
   - Calculates how long a job has been running
   - Works for both finished and still-processing jobs
   - Returns seconds as a decimal (e.g., 125.5 seconds)

2. **`finalise_job_state(job)`**
   - Looks at what results exist
   - Sets the final status and progress
   - Stores failure reasons if something went wrong
   - Called when you want to "finalize" a job without retrying

3. **`process_retry(job_id, db)`** 
   - Enhanced error handling
   - If only one service fails → `partial` state, retry allowed
   - If both services fail → `failed` state, no retry
   - Updates progress to 0% only when completely failed

---

## Frontend Integration Checklist

Your frontend should:
- Poll `/status/{job_id}` every 4 seconds
- Handle all 4 states (processing, done, partial, failed)
- Show retry button only when status is `partial`
- Display progress (0%, 75%, or 100%)
- Show error message when status is `failed` or `partial`

---

## Example Flow

```
1. User uploads video.mp4
   → Returns job_id: "abc-123"

2. Frontend polls /status/abc-123
   → Status: "processing", Progress: (calculating)

3. After 10 seconds, Player Tracking finishes but Crowd Monitoring crashes
   → Status: "partial", Progress: 75%
   → player_result: {...}
   → crowd_result: null
   → failure_reason: "Failed components: crowd"

4. Frontend shows partial results and "Retry Crowd Analysis" button

5. User clicks retry
   → Crowd Monitoring retries

6. Retry succeeds
   → Status: "done", Progress: 100%
   → Both player_result and crowd_result now filled
   → Full analysis displayed
```

---

## Notes for Developers

- Job progress is **not a percentage of time elapsed**. It's based on results:
  - 0% = nothing succeeded
  - 75% = one service succeeded
  - 100% = both succeeded

- The 30-minute "stuck" timeout is configurable in `app/services/job_manager.py` as `STUCK_JOB_MINUTES`

- Retry only works for `partial` jobs. `failed` jobs need to be reuploaded.

- All timestamps are stored in UTC and returned as ISO format strings

---

**Version:** 1.0  
**Date:** 2026-12-17  
**Status:** Complete - All tests passing
