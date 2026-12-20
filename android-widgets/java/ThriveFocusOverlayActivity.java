package __PACKAGE__;

import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * The calm "app blocked" screen shown over an app the person chose to block during a focus session.
 * Built in code (no XML layouts) so it needs no extra resources.
 *
 * Gentle mode offers "Take a break": a 10-second wait, then 5 minutes of access (two per session).
 * Strict mode has no breaks. "Back to focus" returns to the home screen. Phone, messages,
 * emergency, Settings and Thrive are never covered by the guard in the first place.
 */
public class ThriveFocusOverlayActivity extends Activity {
    public static final String EXTRA_PKG = "pkg";

    private static final int C_INK = 0xFFFFFFFF;
    private static final int C_MUTED = 0xFFA8B6D1;
    private static final int C_BLUE = 0xFF3569E8;
    private static final int C_BLUE_SOFT = 0xFF93C5FD;
    private static final int C_AMBER = 0xFFFBBF24;
    private static final int C_DIM = 0xFF8C9BB8;

    private Handler handler;
    private Runnable ticker;

    private String blockedPkg = "";
    private String blockedLabel = "This app";
    private boolean waiting = false;

    private TextView iconView, eyebrow, titleView, bodyView, timeView, timeSub, breakNote, waitNum, waitCaption, footer;
    private Button backBtn, breakBtn, cancelBtn;
    private LinearLayout waitBox;

    private final BroadcastReceiver finishReceiver = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            if (ThriveFocus.ACTION_FINISH_OVERLAY.equals(intent.getAction())) finishOverlay();
            else tick();
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        try { getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); } catch (Exception ignored) {}
        ThriveFocus.overlayVisible = true;
        blockedPkg = getIntent() == null ? "" : String.valueOf(getIntent().getStringExtra(EXTRA_PKG));
        blockedLabel = ThriveFocus.labelFor(this, blockedPkg);
        waiting = ThriveFocus.pendingBreak(this) > 0L && ThriveFocus.breakActive(this, System.currentTimeMillis()) == false;
        handler = new Handler(Looper.getMainLooper());
        ticker = new Runnable() {
            @Override public void run() {
                tick();
                if (handler != null) handler.postDelayed(this, 250L);
            }
        };
        buildUi();
        renderState();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent != null && intent.getStringExtra(EXTRA_PKG) != null) {
            blockedPkg = String.valueOf(intent.getStringExtra(EXTRA_PKG));
            blockedLabel = ThriveFocus.labelFor(this, blockedPkg);
        }
        if (!waiting || dailyUi) renderState();
    }

    @Override
    protected void onResume() {
        super.onResume();
        ThriveFocus.overlayVisible = true;
        IntentFilter f = new IntentFilter();
        f.addAction(ThriveFocus.ACTION_FINISH_OVERLAY);
        f.addAction(ThriveFocus.ACTION_SESSION_ENDED);
        try {
            if (Build.VERSION.SDK_INT >= 33) registerReceiver(finishReceiver, f, Context.RECEIVER_NOT_EXPORTED);
            else registerReceiver(finishReceiver, f);
        } catch (Exception ignored) {}
        if (ThriveFocus.pendingBreak(this) > 0L && !ThriveFocus.breakActive(this, System.currentTimeMillis())) waiting = true;
        renderState();
        if (handler != null && ticker != null) {
            handler.removeCallbacks(ticker);
            handler.postDelayed(ticker, 250L);
        }
    }

    @Override
    protected void onPause() {
        if (handler != null && ticker != null) handler.removeCallbacks(ticker);
        ThriveFocus.overlayVisible = false;
        boolean hadCamera = camera != null;
        releaseCamera();
        if (hadCamera && dailyUi && !isFinishing()) buildDaily(false);
        try { unregisterReceiver(finishReceiver); } catch (Exception ignored) {}
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (handler != null && ticker != null) handler.removeCallbacks(ticker);
        handler = null;
        releaseCamera();
        ThriveFocus.overlayVisible = false;
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        // A hardware/gesture Back never drops straight into the blocked app.
        goHome();
    }

    /* ---------------- behaviour ---------------- */

    private void finishOverlay() {
        if (isFinishing()) return;
        releaseCamera();
        try { finish(); overridePendingTransition(0, 0); } catch (Exception ignored) {}
    }

    private void goHome() {
        ThriveFocus.cancelBreakRequest(this);
        waiting = false;
        try {
            Intent home = new Intent(Intent.ACTION_MAIN);
            home.addCategory(Intent.CATEGORY_HOME);
            home.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(home);
        } catch (Exception e) {
            try {
                Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
                if (launch != null) {
                    launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
                    startActivity(launch);
                }
            } catch (Exception ignored) {}
        }
        finishOverlay();
    }

    private void tick() {
        long now = System.currentTimeMillis();
        if (ThriveFocus.dailyDue(this,blockedPkg)) { showDaily(); return; }
        if (dailyUi) { releaseCamera(); dailyUi=false; buildUi(); renderState(); return; }
        if (!ThriveFocus.timerBlocks(this,blockedPkg,now)) { finishOverlay(); return; }
        if (waiting) {
            long pending = ThriveFocus.pendingBreak(this);
            if (pending <= 0L) {
                if (ThriveFocus.breakActive(this, now)) {
                    // The guard confirmed the break first: reveal the app.
                    finishOverlay();
                    return;
                }
                waiting = false;
                renderState();
                return;
            }
            long left = pending - now;
            if (left <= 0L) {
                ThriveFocus.confirmBreak(this, now);
                waiting = false;
                finishOverlay();
                return;
            }
            waitNum.setText(String.valueOf((int) Math.ceil(left / 1000.0)));
            return;
        }
        updateTimes(now);
        updateBreakButton(now);
    }

    private void updateTimes(long now) {
        long remain = Math.max(0L, ThriveFocus.endsAt(this) - now);
        timeView.setText(ThriveFocus.fmt(remain));
        timeSub.setText("left in " + ThriveFocus.fmt(ThriveFocus.durationSec(this)*1000L) + " session · started " + ThriveFocus.fmt(Math.max(0L, now - ThriveFocus.startedAt(this))) + " ago");
    }

    private void updateBreakButton(long now) {
        boolean strict = ThriveFocus.strict(this);
        int left = ThriveFocus.breaksLeft(this);
        boolean onBreak = ThriveFocus.breakActive(this, now);
        if (onBreak) {
            // A break is active while the overlay is somehow still visible: let the person through.
            finishOverlay();
            return;
        }
        if (strict || left <= 0) {
            breakBtn.setVisibility(View.GONE);
        } else {
            breakBtn.setVisibility(View.VISIBLE);
            breakBtn.setText("Take a break · " + left + " left");
        }
        if (strict) {
            breakNote.setText("Strict mode is on: there are no breaks in this session.");
        } else if (left > 0) {
            breakNote.setText("Gentle mode: each break lasts 5 minutes and starts after a 10-second wait. The app is blocked again when the break ends.");
        } else {
            breakNote.setText("Both breaks for this session have been used. This one is blocked until the timer ends.");
        }
    }

    private void renderState() {
        if (ThriveFocus.dailyDue(this,blockedPkg)) { showDaily(); return; }
        if (dailyUi) { releaseCamera(); dailyUi=false; buildUi(); }
        if (!ThriveFocus.timerBlocks(this,blockedPkg,System.currentTimeMillis())) { finishOverlay(); return; }
        if (waiting) {
            iconView.setVisibility(View.GONE);
            waitBox.setVisibility(View.VISIBLE);
            timeView.setVisibility(View.GONE);
            timeSub.setVisibility(View.GONE);
            backBtn.setVisibility(View.GONE);
            breakBtn.setVisibility(View.GONE);
            breakNote.setVisibility(View.GONE);
            cancelBtn.setVisibility(View.VISIBLE);
            titleView.setText("Take a breath");
            bodyView.setText("Your break starts in a few seconds. Cancel if you would rather keep focusing.");
            eyebrow.setText("FOCUS · BREAK WAIT");
            long left = Math.max(0L, ThriveFocus.pendingBreak(this) - System.currentTimeMillis());
            waitNum.setText(String.valueOf((int) Math.ceil(left / 1000.0)));
        } else {
            iconView.setVisibility(View.VISIBLE);
            waitBox.setVisibility(View.GONE);
            timeView.setVisibility(View.VISIBLE);
            timeSub.setVisibility(View.VISIBLE);
            backBtn.setVisibility(View.VISIBLE);
            cancelBtn.setVisibility(View.GONE);
            breakNote.setVisibility(View.VISIBLE);
            eyebrow.setText("FOCUS MODE");
            titleView.setText(blockedLabel + " is blocked");
            bodyView.setText("You chose to stay away from " + blockedLabel + " during this focus session. It opens again when the timer runs out.");
            updateTimes(System.currentTimeMillis());
            updateBreakButton(System.currentTimeMillis());
        }
    }

    /* Daily challenge: offline, on-device pose landmarks; no photo/video storage. */
    private boolean dailyUi = false, cameraRequested = false, processing = false;
    private android.hardware.Camera camera;
    private com.google.mlkit.vision.pose.PoseDetector poseDetector;
    private android.view.SurfaceView cameraView;
    private android.widget.ProgressBar repProgress;
    private TextView repCount, poseHint;
    private int rep = 0, phase = 0, stableFrames = 0, rotationDegrees = 0, cameraGeneration = 0;
    private long loweredAt = 0L, lastValid = 0L, lastRep = 0L;
    private static final int CAMERA_PERMISSION = 2801;

    private void showDaily() {
        if (dailyUi) return;
        dailyUi = true;
        buildDaily(false);
    }

    private void buildDaily(boolean preview) {
        android.widget.ScrollView scroll = new android.widget.ScrollView(this);
        scroll.setFillViewport(true);
        scroll.setBackground(new GradientDrawable(GradientDrawable.Orientation.TL_BR,
            new int[]{0xFF081020, 0xFF162542, 0xFF0A1529}));
        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setGravity(Gravity.CENTER_HORIZONTAL);
        col.setPadding(dp(22),dp(24),dp(22),dp(22));
        scroll.addView(col,new android.widget.ScrollView.LayoutParams(-1,-2));
        TextView brand=text("THRIVE  /  DAILY FOCUS",12,C_BLUE_SOFT,true);
        brand.setLetterSpacing(.12f);
        col.addView(brand,lp(-1,-2,0));
        TextView title=text(preview ? "Live rep counter" : "10 push-ups",32,C_INK,true);
        col.addView(title,lp(-1,-2,12));
        col.addView(text(preview ? "Position your phone so your whole body is visible from the side."
            : "Today's optional movement challenge before opening " + blockedLabel + ".",15,C_MUTED,false),lp(-1,-2,8));
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setGravity(Gravity.CENTER_HORIZONTAL);
        card.setPadding(dp(16),dp(18),dp(16),dp(18));
        card.setBackground(rounded(0xFF15243D,0xFF314969,1,24));
        col.addView(card,lp(-1,-2,18));
        repCount=text(rep + " / 10",48,C_INK,true);
        repCount.setIncludeFontPadding(false);
        card.addView(repCount,lp(-1,-2,0));
        repProgress=new android.widget.ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal);
        repProgress.setMax(10);repProgress.setProgress(rep);
        repProgress.setProgressTintList(android.content.res.ColorStateList.valueOf(0xFF54DDB5));
        repProgress.setProgressBackgroundTintList(android.content.res.ColorStateList.valueOf(0xFF30405A));
        card.addView(repProgress,lp(-1,dp(12),12));
        poseHint=text(preview?"Starting private camera…":"One set. Once per day. Camera stays on your device.",14,C_MUTED,false);
        card.addView(poseHint,lp(-1,-2,12));
        if (preview) {
            cameraView=new android.view.SurfaceView(this);
            cameraView.setContentDescription("Private live camera preview");
            card.addView(cameraView,lp(-1,dp(205),14));
            cameraView.getHolder().addCallback(new android.view.SurfaceHolder.Callback() {
                @Override public void surfaceCreated(android.view.SurfaceHolder h) { openPoseCamera(h); }
                @Override public void surfaceChanged(android.view.SurfaceHolder h,int format,int w,int ht) {}
                @Override public void surfaceDestroyed(android.view.SurfaceHolder h) { releaseCamera(); }
            });
        } else {
            Button start = button("Start private camera",16,C_INK,rounded(C_BLUE,C_BLUE,0,18));
            start.setOnClickListener(v -> requestCameraChallenge());
            col.addView(start,lp(-1,dp(56),18));
        }
        Button skip=button("Skip today",15,C_MUTED,rounded(0xFF17263C,0xFF3A516B,1,17));
        skip.setOnClickListener(v -> finishDaily(false));
        col.addView(skip,lp(-1,dp(52),12));
        Button exit=button("Back to home",15,C_INK,rounded(0xFF24354F,0xFF3A516B,1,17));
        exit.setOnClickListener(v -> goHome());
        col.addView(exit,lp(-1,dp(52),10));
        col.addView(text("Only move if comfortable. Skip if you feel unwell, have pain, or cannot use the camera. No footage is recorded or uploaded.",12,C_DIM,false),lp(-1,-2,14));
        setContentView(scroll);
    }

    private void requestCameraChallenge() {
        if (Build.VERSION.SDK_INT >= 23 && checkSelfPermission(android.Manifest.permission.CAMERA) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            cameraRequested=true;
            requestPermissions(new String[]{android.Manifest.permission.CAMERA}, CAMERA_PERMISSION);
        } else { cameraRequested=false; buildDaily(true); }
    }

    @Override public void onRequestPermissionsResult(int requestCode,String[] permissions,int[] results) {
        super.onRequestPermissionsResult(requestCode,permissions,results);
        if (requestCode==CAMERA_PERMISSION) {
            cameraRequested=false;
            if(results.length>0 && results[0]==android.content.pm.PackageManager.PERMISSION_GRANTED && dailyUi) buildDaily(true);
            else if(dailyUi && poseHint!=null) poseHint.setText("Camera permission was not granted. Try again or skip today.");
        }
    }

    private void openPoseCamera(android.view.SurfaceHolder holder) {
        if (!dailyUi || isFinishing() || camera != null) return;
        try {
            int index=0;
            android.hardware.Camera.CameraInfo info=new android.hardware.Camera.CameraInfo();
            int count=android.hardware.Camera.getNumberOfCameras();
            if(count==0) throw new IllegalStateException("No camera");
            for(int i=0;i<count;i++) {
                android.hardware.Camera.getCameraInfo(i,info);
                if(info.facing==android.hardware.Camera.CameraInfo.CAMERA_FACING_FRONT){index=i;break;}
            }
            android.hardware.Camera.getCameraInfo(index,info);
            camera=android.hardware.Camera.open(index);
            int display=getWindowManager().getDefaultDisplay().getRotation();
            int degrees=display==android.view.Surface.ROTATION_90?90:display==android.view.Surface.ROTATION_180?180:display==android.view.Surface.ROTATION_270?270:0;
            boolean front=info.facing==android.hardware.Camera.CameraInfo.CAMERA_FACING_FRONT;
            rotationDegrees=front?(info.orientation+degrees)%360:(info.orientation-degrees+360)%360;
            camera.setDisplayOrientation(front?(360-rotationDegrees)%360:rotationDegrees);
            android.hardware.Camera.Parameters params=camera.getParameters();
            android.hardware.Camera.Size best=params.getPreviewSize();
            double bestScore=Double.MAX_VALUE;
            for(android.hardware.Camera.Size sz:params.getSupportedPreviewSizes()) {
                double score=Math.abs(sz.width*sz.height-640*480)+Math.abs((double)sz.width/sz.height-4.0/3.0)*100000;
                if(score<bestScore){bestScore=score;best=sz;}
            }
            params.setPreviewSize(best.width,best.height);
            params.setPreviewFormat(android.graphics.ImageFormat.NV21);
            camera.setParameters(params);
            final int w=best.width,h=best.height,generation=++cameraGeneration,rotation=rotationDegrees;
            poseDetector=com.google.mlkit.vision.pose.PoseDetection.getClient(
                new com.google.mlkit.vision.pose.defaults.PoseDetectorOptions.Builder()
                    .setDetectorMode(com.google.mlkit.vision.pose.defaults.PoseDetectorOptions.STREAM_MODE).build());
            camera.setPreviewDisplay(holder);
            camera.addCallbackBuffer(new byte[w*h*3/2]);
            camera.addCallbackBuffer(new byte[w*h*3/2]);
            camera.setPreviewCallbackWithBuffer((bytes,cam) -> {
                if(bytes==null) return;
                if(processing || generation!=cameraGeneration || poseDetector==null) {
                    try{cam.addCallbackBuffer(bytes);}catch(Exception ignored){} return;
                }
                processing=true;
                try {
                    com.google.mlkit.vision.common.InputImage img=com.google.mlkit.vision.common.InputImage.fromByteArray(
                        bytes,w,h,rotation,com.google.mlkit.vision.common.InputImage.IMAGE_FORMAT_NV21);
                    poseDetector.process(img)
                        .addOnSuccessListener(pose -> { if(generation==cameraGeneration && dailyUi) analysePose(pose); })
                        .addOnFailureListener(e -> { if(generation==cameraGeneration && poseHint!=null) poseHint.setText("Keep your whole body in view. Try again or skip today."); })
                        .addOnCompleteListener(task -> {
                            if(generation==cameraGeneration){processing=false;try{cam.addCallbackBuffer(bytes);}catch(Exception ignored){}}
                        });
                } catch(Exception e) { processing=false; try{cam.addCallbackBuffer(bytes);}catch(Exception ignored){} }
            });
            camera.startPreview();
            poseHint.setText("Start in the top position; keep your whole body in frame.");
        } catch(Exception e) {
            releaseCamera();
            if(poseHint!=null)poseHint.setText("Camera unavailable. You can go back and retry, or skip today.");
        }
    }

    private void releaseCamera() {
        ++cameraGeneration;processing=false;phase=0;stableFrames=0;
        android.hardware.Camera cam=camera;camera=null;
        if(cam!=null)try { cam.setPreviewCallbackWithBuffer(null);cam.stopPreview();cam.release(); }catch(Exception ignored){}
        com.google.mlkit.vision.pose.PoseDetector detector=poseDetector;poseDetector=null;
        if(detector!=null)try{detector.close();}catch(Exception ignored){}
    }

    private static float angle(android.graphics.PointF a,android.graphics.PointF b,android.graphics.PointF c) {
        double ux=a.x-b.x,uy=a.y-b.y,vx=c.x-b.x,vy=c.y-b.y;
        double den=Math.hypot(ux,uy)*Math.hypot(vx,vy);
        return den<1?0:(float)Math.toDegrees(Math.acos(Math.max(-1,Math.min(1,(ux*vx+uy*vy)/den))));
    }
    private com.google.mlkit.vision.pose.PoseLandmark[] side(com.google.mlkit.vision.pose.Pose pose,boolean left) {
        int[] ids=left?new int[]{11,13,15,23,25,27}:new int[]{12,14,16,24,26,28};
        com.google.mlkit.vision.pose.PoseLandmark[] a=new com.google.mlkit.vision.pose.PoseLandmark[ids.length];
        for(int i=0;i<ids.length;i++)a[i]=pose.getPoseLandmark(ids[i]);
        return a;
    }
    private float quality(com.google.mlkit.vision.pose.PoseLandmark[] a) {
        float min=1;for(com.google.mlkit.vision.pose.PoseLandmark l:a) {
            if(l==null)return 0;min=Math.min(min,l.getInFrameLikelihood());
        }return min;
    }
    private void analysePose(com.google.mlkit.vision.pose.Pose pose) {
        if(rep>=10 || poseHint==null)return;
        long now=android.os.SystemClock.elapsedRealtime();
        com.google.mlkit.vision.pose.PoseLandmark[] left=side(pose,true),right=side(pose,false);
        com.google.mlkit.vision.pose.PoseLandmark[] a=quality(left)>=quality(right)?left:right;
        if(quality(a)<.60f) { if(now-lastValid>850){phase=0;stableFrames=0;}poseHint.setText("Move back until shoulders, arms, hips and feet are visible.");return; }
        android.graphics.PointF shoulder=a[0].getPosition(),elbow=a[1].getPosition(),wrist=a[2].getPosition(),
            hip=a[3].getPosition(),knee=a[4].getPosition(),ankle=a[5].getPosition();
        float torso=angle(shoulder,hip,ankle),arm=angle(shoulder,elbow,wrist);
        double dx=ankle.x-shoulder.x,dy=ankle.y-shoulder.y;
        // Reject standing arm movements and partly framed poses. A side-on, near-horizontal body is needed.
        if(torso<145 || Math.abs(dx)<Math.abs(dy)*1.12 || angle(hip,knee,ankle)<140) {
            if(now-lastValid>850){phase=0;stableFrames=0;}poseHint.setText("Keep your body visible from the side and use a comfortable position.");return;
        }
        lastValid=now;
        boolean up=arm>=150, down=arm<=105;
        if(phase==0) {
            stableFrames=up?stableFrames+1:0;
            if(stableFrames>=2){phase=1;stableFrames=0;}
            poseHint.setText("Ready when your arms are extended.");
        } else if(phase==1) {
            stableFrames=down?stableFrames+1:0;
            if(stableFrames>=2){phase=2;loweredAt=now;stableFrames=0;}
            poseHint.setText("Lower at a comfortable pace.");
        } else {
            stableFrames=up?stableFrames+1:0;
            if(stableFrames>=2 && now-loweredAt>=220 && now-lastRep>=500) {
                phase=1;stableFrames=0;lastRep=now;rep++;
                repCount.setText(rep+" / 10");repProgress.setProgress(rep);
                if(rep==10) { poseHint.setText("Challenge verified");finishDaily(true);return; }
            }
            poseHint.setText("Return to the top position.");
        }
    }

    private void finishDaily(boolean verified) {
        if(!dailyUi || isFinishing())return;
        ThriveFocus.finishDaily(this,verified); releaseCamera();
        if(ThriveFocus.timerBlocks(this,blockedPkg,System.currentTimeMillis())) {
            dailyUi=false;buildUi();renderState();return;
        }
        try {
            Intent launch=getPackageManager().getLaunchIntentForPackage(blockedPkg);
            if(launch!=null){launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);startActivity(launch);}
        }catch(Exception ignored){}
        finishOverlay();
    }

    /* ---------------- UI ---------------- */

    private int dp(int v) {
        return (int) (v * getResources().getDisplayMetrics().density + 0.5f);
    }

    private GradientDrawable rounded(int fill, int stroke, int strokeDp, int radiusDp) {
        GradientDrawable g = new GradientDrawable();
        g.setShape(GradientDrawable.RECTANGLE);
        g.setColor(fill);
        g.setCornerRadius(dp(radiusDp));
        if (strokeDp > 0) g.setStroke(dp(strokeDp), stroke);
        return g;
    }

    private TextView text(String s, float sp, int color, boolean bold) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        t.setTextColor(color);
        t.setGravity(Gravity.CENTER);
        t.setTypeface(Typeface.create("sans-serif", bold ? Typeface.BOLD : Typeface.NORMAL));
        t.setLineSpacing(dp(3), 1.15f);
        return t;
    }

    private LinearLayout.LayoutParams lp(int w, int h, int topDp) {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(w, h);
        p.topMargin = dp(topDp);
        p.gravity = Gravity.CENTER_HORIZONTAL;
        return p;
    }

    private Button button(String label, float sp, int textColor, GradientDrawable bg) {
        Button b = new Button(this);
        b.setText(label);
        b.setAllCaps(false);
        b.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        b.setTextColor(textColor);
        b.setTypeface(Typeface.create("sans-serif", Typeface.BOLD));
        try { b.setBackgroundTintList(null); } catch (Exception ignored) {}
        b.setBackground(bg);
        b.setGravity(Gravity.CENTER);
        b.setMinHeight(dp(54));
        b.setMinimumHeight(dp(54));
        b.setPadding(dp(18), dp(12), dp(18), dp(12));
        b.setStateListAnimator(null);
        return b;
    }

    private void buildUi() {
        FrameLayout root = new FrameLayout(this);
        GradientDrawable bg = new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, new int[]{0xFF0B1222, 0xFF111A30, 0xFF0B1222});
        root.setBackground(bg);

        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setGravity(Gravity.CENTER_HORIZONTAL);
        FrameLayout.LayoutParams colLp = new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.CENTER);
        int pad = dp(28);
        col.setPadding(pad, dp(24), pad, dp(24));

        iconView = text("⏳", 54f, C_AMBER, false);
        col.addView(iconView, lp(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT, 0));

        eyebrow = text("FOCUS MODE", 12f, C_BLUE_SOFT, true);
        eyebrow.setLetterSpacing(0.16f);
        col.addView(eyebrow, lp(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT, 10));

        titleView = text("This app is blocked", 28f, C_INK, true);
        titleView.setLineSpacing(dp(2), 1.05f);
        col.addView(titleView, lp(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT, 12));

        bodyView = text("", 15f, C_MUTED, false);
        col.addView(bodyView, lp(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT, 12));

        timeView = text("00:00", 62f, C_INK, true);
        timeView.setIncludeFontPadding(false);
        timeView.setLineSpacing(0f, 1f);
        col.addView(timeView, lp(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT, 26));

        timeSub = text("", 12.5f, C_MUTED, false);
        col.addView(timeSub, lp(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT, 6));

        waitBox = new LinearLayout(this);
        waitBox.setOrientation(LinearLayout.VERTICAL);
        waitBox.setGravity(Gravity.CENTER_HORIZONTAL);
        waitBox.setVisibility(View.GONE);
        waitNum = text("10", 68f, C_AMBER, true);
        waitNum.setIncludeFontPadding(false);
        waitBox.addView(waitNum, lp(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT, 0));
        waitCaption = text("seconds until your break starts", 13f, C_MUTED, false);
        waitBox.addView(waitCaption, lp(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT, 4));
        LinearLayout.LayoutParams wbLp = lp(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT, 22);
        col.addView(waitBox, wbLp);

        breakNote = text("", 13f, C_MUTED, false);
        col.addView(breakNote, lp(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT, 22));

        backBtn = button("Back to focus", 16f, C_INK, rounded(C_BLUE, C_BLUE, 0, 18));
        backBtn.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { goHome(); }
        });
        col.addView(backBtn, lp(LinearLayout.LayoutParams.MATCH_PARENT, dp(56), 24));

        breakBtn = button("Take a break", 15f, C_AMBER, rounded(0x1AFBBF24, 0x99FBBF24, 1, 18));
        breakBtn.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                if (ThriveFocus.requestBreak(ThriveFocusOverlayActivity.this, System.currentTimeMillis())) {
                    waiting = true;
                    renderState();
                } else {
                    renderState();
                }
            }
        });
        col.addView(breakBtn, lp(LinearLayout.LayoutParams.MATCH_PARENT, dp(54), 12));

        cancelBtn = button("Cancel break", 15f, 0xFFE2E8F0, rounded(0x1AFFFFFF, 0x40FFFFFF, 1, 18));
        cancelBtn.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                ThriveFocus.cancelBreakRequest(ThriveFocusOverlayActivity.this);
                waiting = false;
                renderState();
            }
        });
        col.addView(cancelBtn, lp(LinearLayout.LayoutParams.MATCH_PARENT, dp(54), 24));

        footer = text("Calls, messages, emergency, Settings and Thrive are never blocked.", 12f, C_DIM, false);
        col.addView(footer, lp(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT, 22));

        root.addView(col, colLp);
        setContentView(root);
    }
}
