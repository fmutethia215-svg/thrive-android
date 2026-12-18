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
            finishOverlay();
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
        if (!waiting) renderState();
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
        try { unregisterReceiver(finishReceiver); } catch (Exception ignored) {}
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (handler != null && ticker != null) handler.removeCallbacks(ticker);
        handler = null;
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
        if (!ThriveFocus.isRunning(this) || now >= ThriveFocus.endsAt(this)) {
            finishOverlay();
            return;
        }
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
        int mins = ThriveFocus.durationMin(this);
        timeSub.setText("left in this " + mins + "-minute session · started " + ThriveFocus.fmt(Math.max(0L, now - ThriveFocus.startedAt(this))) + " ago");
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
        if (!ThriveFocus.isRunning(this)) { finishOverlay(); return; }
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
