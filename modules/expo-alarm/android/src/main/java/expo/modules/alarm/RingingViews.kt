package expo.modules.alarm

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Typeface
import android.os.Build
import android.text.Editable
import android.text.SpannableString
import android.text.TextPaint
import android.text.TextWatcher
import android.text.format.DateFormat
import android.text.style.LocaleSpan
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.accessibility.AccessibilityNodeInfo
import android.view.animation.AccelerateDecelerateInterpolator
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextClock
import android.widget.TextView
import java.util.Date
import java.util.Locale
import kotlin.math.ceil

// The ringing figures, as JS RINGING_TYPE, RINGING_HALO and TASK_ENTER_MS.
internal object RingingLook {
    const val NAME_SP = 44f
    const val TIME_SP = 104f
    const val TIME_MIN_SP = 48f
    const val PERIOD_SP = 22f
    const val PERIOD_GAP_DP = 8
    const val LINE_SP = 18f
    const val CALL_SP = 26f
    const val CALL_MEANING_SP = 16f
    const val CALL_GAP_DP = 12
    const val HALO_SIZE_DP = 316
    const val HALO_RING_DP = 1.5f
    const val HALO_INSET_DP = 12
    const val HALO_BREATH_MS = 2400L
    const val HALO_SCALE = 1.06f
    const val HALO_REST_OPACITY = 0.3f
    const val HALO_LOW_OPACITY = 0.08f
    const val ENTER_MS = 280L
    const val SNOOZE_MIN_DP = 64
    const val EDGE_DP = 1.5f
    const val CONTROL_RADIUS_DP = 12f
    const val CARD_RADIUS_DP = 16f
    const val MARK_DP = 72
    const val MARK_EDGE_DP = 3f
    const val GREETING_SP = 38f
    const val DONE_MIN_DP = 80
    const val FIGURE_12_HOUR = "h:mm"
    const val FIGURE_24_HOUR = "HH:mm"
    const val PERIOD = "a"
}

// The ringing column: the room it is given, at most the JS column's width.
internal class RingingColumn(context: Context) : LinearLayout(context) {

    init {
        orientation = VERTICAL
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        // Measured on every layout, so an unfold or a turn keeps the cap.
        if (MeasureSpec.getMode(widthMeasureSpec) == MeasureSpec.UNSPECIFIED) {
            super.onMeasure(widthMeasureSpec, heightMeasureSpec)
            return
        }
        // Read now: an unfold can move the column to a screen of another density.
        val width = RingingCard.widthPx(MeasureSpec.getSize(widthMeasureSpec), resources.displayMetrics.density)
        super.onMeasure(MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY), heightMeasureSpec)
    }
}

// TalkBack picks its voice from the span, whatever the phone's language.
private fun arabicWords(words: String): SpannableString =
    SpannableString(words).apply { setSpan(LocaleSpan(Locale("ar")), 0, length, 0) }

internal fun accessibilityHeading(view: View) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) view.isAccessibilityHeading = true
}

// Moves TalkBack's focus once the view is laid out, as JS focusOn.
internal fun focusForReader(view: View) {
    view.post { view.performAccessibilityAction(AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS, null) }
}

// A thin ring behind the time; it breathes while shown, as JS RingingHalo.
internal class RingingHalo(context: Context) : View(context) {

    private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = context.dpf(RingingLook.HALO_RING_DP)
        color = Color.parseColor(COLOR_PRIMARY)
    }

    private val breath = ValueAnimator.ofFloat(0f, 1f).apply {
        duration = RingingLook.HALO_BREATH_MS / 2
        repeatCount = ValueAnimator.INFINITE
        repeatMode = ValueAnimator.REVERSE
        interpolator = AccelerateDecelerateInterpolator()
        addUpdateListener { rest(it.animatedValue as Float) }
    }

    init {
        importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
        rest(0f)
    }

    private fun rest(at: Float) {
        alpha = RingingLook.HALO_REST_OPACITY + (RingingLook.HALO_LOW_OPACITY - RingingLook.HALO_REST_OPACITY) * at
        val scale = 1f + (RingingLook.HALO_SCALE - 1f) * at
        scaleX = scale
        scaleY = scale
    }

    // The halo fills the header after the heading and minimum height size it.
    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val height = if (MeasureSpec.getMode(heightMeasureSpec) == MeasureSpec.EXACTLY) {
            MeasureSpec.getSize(heightMeasureSpec)
        } else {
            0
        }
        setMeasuredDimension(getDefaultSize(suggestedMinimumWidth, widthMeasureSpec), height)
    }

    // The ring keeps its size where it fits, and room for its breath where not.
    val diameter: Float
        get() = minOf(minOf(width, height) / RingingLook.HALO_SCALE, context.dpf(RingingLook.HALO_SIZE_DP.toFloat()))

    override fun onDraw(canvas: Canvas) {
        canvas.drawCircle(width / 2f, height / 2f, (diameter - paint.strokeWidth) / 2f, paint)
    }

    // Still while a quiet runs, as JS RingingHalo's breathing.
    var breathing = true
        set(value) {
            field = value
            settle(isShown)
        }

    override fun onVisibilityAggregated(isVisible: Boolean) {
        super.onVisibilityAggregated(isVisible)
        settle(isVisible)
    }

    private fun settle(isVisible: Boolean) {
        if (isVisible && breathing && !animationsOff(context)) {
            if (!breath.isStarted) breath.start()
        } else {
            breath.cancel()
            rest(0f)
        }
    }

    override fun onDetachedFromWindow() {
        breath.cancel()
        super.onDetachedFromWindow()
    }
}

// The ringing header: the name, the time, the halo and Fajr's call, as JS RingingFace.
internal class RingingHeaderView(
    private val context: Context,
    type: RingingScreen.Type,
    moment: RingingScreen.Moment?,
    sideRoom: Int,
) {

    private val header = RingingScreen.header(type, hasMoment = moment != null)

    // The prayer's moment, fixed, when it heads the screen; the clock otherwise.
    private val shownMoment = moment.takeIf { header.time == RingingScreen.Time.PRAYER }
    private val alarmName = context.getString(RingingStrings.of(header.alarm))
    private val prayerName = header.prayer?.let { context.getString(RingingStrings.of(it)) }

    private val announcer = spokenStatus(context)

    private val halo = RingingHalo(context)

    var breathing: Boolean
        get() = halo.breathing
        set(value) {
            halo.breathing = value
        }

    private val figure = timeText(RingingLook.FIGURE_12_HOUR, RingingLook.FIGURE_24_HOUR).apply {
        maxLines = 1
        textSize = RingingLook.TIME_SP
        setTextColor(Color.parseColor(COLOR_TEXT))
        typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
        includeFontPadding = false
        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    }

    // The period shows on a 12-hour clock only, as JS time.period.
    private val period = timeText(RingingLook.PERIOD, RingingLook.PERIOD).apply {
        textSize = RingingLook.PERIOD_SP
        setTextColor(Color.parseColor(COLOR_TEXT))
        typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        visibility = if (DateFormat.is24HourFormat(context)) View.GONE else View.VISIBLE
        layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT,
        ).apply { marginStart = context.dp(RingingLook.PERIOD_GAP_DP) }
    }

    private val timeRow = LinearLayout(context).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER
        layoutParams = matchWidth()
        addView(figure)
        addView(period)
        addOnLayoutChangeListener { _, _, _, _, _, _, _, _, _ -> post { fitFigure() } }
    }

    private val heading = LinearLayout(context).apply {
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER_HORIZONTAL
        isFocusable = true
        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_YES
        accessibilityHeading(this)
        layoutParams = FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.WRAP_CONTENT,
            Gravity.CENTER,
        )
        if (header.prayer != null) {
            addView(line(RingingLook.LINE_SP, COLOR_TEXT_MUTED).apply {
                text = context.getString(R.string.overlay_ringing_prayer_alarm)
            })
        }
        addView(line(RingingLook.NAME_SP, COLOR_TEXT).apply {
            text = context.getString(RingingStrings.of(header.name))
            setTypeface(typeface, Typeface.BOLD)
        })
        addView(timeRow)
        addView(announcer)
    }

    private val ringed = FrameLayout(context).apply {
        layoutParams = matchWidth()
        minimumHeight = context.dp(RingingLook.HALO_SIZE_DP)
        // The ring may pass the column's edges, as in JS, so a narrow phone keeps its size.
        addView(halo, FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.MATCH_PARENT,
        ).apply { setMargins(-sideRoom, 0, -sideRoom, 0) })
        addView(heading)
    }

    // The call stands under the ring, so the name and the time keep its centre.
    val view: View = LinearLayout(context).apply {
        orientation = LinearLayout.VERTICAL
        layoutParams = matchWidth()
        // The ring passes this column's edges too.
        clipChildren = false
        addView(ringed)
        RingingStrings.callOf(type)?.let { addView(callView(it)) }
    }

    val hasCall: Boolean = RingingStrings.callOf(type) != null

    // The name, the time and the call keep the room the ring gives up.
    fun leaveRingOut() {
        halo.visibility = View.GONE
        ringed.minimumHeight = 0
    }

    init {
        figure.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(text: CharSequence?, start: Int, count: Int, after: Int) = Unit
            override fun onTextChanged(text: CharSequence?, start: Int, before: Int, count: Int) = Unit
            override fun afterTextChanged(text: Editable?) {
                describe()
                timeRow.post { fitFigure() }
            }
        })
        describe()
    }

    // As JS adjustsFontSizeToFit: the figure shrinks to the room the ring and the period leave.
    private fun fitFigure() {
        // Measured, not read: a figure that fills the row leaves the period no width.
        val periodRoom = if (period.visibility == View.GONE) 0 else {
            ceil(period.paint.measureText(period.text.toString())).toInt() +
                period.paddingLeft + period.paddingRight + context.dp(RingingLook.PERIOD_GAP_DP)
        }
        val row = timeRow.width - periodRoom
        if (row <= 0) return
        val paint = TextPaint(figure.paint)
        val text = figure.text.toString()
        val metrics = context.resources.displayMetrics
        val sp = TextFit.sp(RingingLook.TIME_SP, RingingLook.TIME_MIN_SP) { size ->
            paint.textSize = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, size, metrics)
            val scale = paint.textSize / figure.textSize
            paint.measureText(text) <= minOf(row.toFloat(), ringWidthAt(digitsBottom(scale)) - periodRoom)
        }
        val px = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, sp, metrics)
        if (figure.textSize != px) figure.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp)
    }

    // How far below the ring's centre the digits end, with the figure scaled.
    private fun digitsBottom(scale: Float): Float {
        val line = figure.height * scale
        val row = maxOf(line, period.height.toFloat())
        val baseline = (row - line) / 2 + figure.baseline * scale
        val headingHeight = heading.height - timeRow.height + row
        return timeRow.top + baseline - headingHeight / 2
    }

    // With the ring left out, the row alone bounds the figure.
    private fun ringWidthAt(offset: Float): Float {
        if (halo.visibility == View.GONE) return timeRow.width.toFloat()
        return TextFit.chord(halo.diameter - 2 * context.dpf(RingingLook.HALO_INSET_DP.toFloat()), offset)
    }

    // A TextClock ticks; the prayer's moment is drawn once with the same pattern and formatter.
    private fun timeText(format12: String, format24: String): TextView = shownMoment?.let { fixed ->
        TextView(context).apply {
            val pattern = if (DateFormat.is24HourFormat(context)) format24 else format12
            text = DateFormat.format(pattern, fixed.calendar())
        }
    } ?: TextClock(context).apply {
        format12Hour = format12
        format24Hour = format24
    }

    private fun line(sizeSp: Float, color: String): TextView = overlayText(context, sizeSp, color).apply {
        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    }

    private fun callView(call: RingingStrings.Saying): View = LinearLayout(context).apply {
        orientation = LinearLayout.VERTICAL
        layoutParams = matchWidth().apply {
            topMargin = context.dp(RingingLook.CALL_GAP_DP)
            bottomMargin = context.dp(RingingLook.CALL_GAP_DP)
        }
        addView(overlayText(context, RingingLook.CALL_SP, COLOR_TEXT).apply {
            text = arabicWords(call.words)
            setTypeface(typeface, Typeface.BOLD)
        })
        val meaning = context.getString(call.meaning)
        // A meaning that is the words themselves, as in Arabic, is not said twice.
        if (meaning != call.words) {
            addView(overlayText(context, RingingLook.CALL_MEANING_SP, COLOR_TEXT_MUTED).apply { text = meaning })
        }
    }

    // As JS: a prayer alarm on the clock says the time now; others say the alarm.
    private fun describe() {
        val format = DateFormat.getTimeFormat(context)
        val spoken = shownMoment?.let { fixed ->
            format.timeZone = fixed.calendar().timeZone
            format.format(Date(fixed.at))
        } ?: format.format(Date())
        heading.contentDescription = when (header.heading) {
            RingingScreen.Heading.CURRENT_TIME -> context.getString(RingingStrings.of(header.heading), spoken)
            RingingScreen.Heading.RINGING_AT -> context.getString(RingingStrings.of(header.heading), alarmName, spoken)
        }
    }

    fun show() {
        view.visibility = View.VISIBLE
        announce()
    }

    fun hide() {
        view.visibility = View.GONE
    }

    // Said once per showing, as the JS screen says it on each mount.
    fun announce() {
        val message = when (header.announcement) {
            RingingScreen.Announcement.PRAYER -> context.getString(RingingStrings.of(header.announcement), prayerName)
            RingingScreen.Announcement.CUSTOM -> context.getString(RingingStrings.of(header.announcement))
        }
        announcer.say(null)
        announcer.post { announcer.say(message) }
    }
}

// Snooze, or one line in its place, as JS SnoozeSlot.
internal class SnoozeSlotView(
    private val context: Context,
    use: RingingScreen.SnoozeUse,
    minutes: Int,
    onSnooze: () -> Unit,
) {
    private val open = RingingScreen.snoozeOpen(use)
    private val place = RingingScreen.snoozePlace(open, use.enabled)

    val view: View = RingingStrings.of(place)?.let { line ->
        overlayText(context, RingingLook.LINE_SP, COLOR_TEXT_MUTED).apply {
            text = context.getString(line)
            minHeight = context.dp(RingingLook.SNOOZE_MIN_DP)
        }
    } ?: snoozeButton(minutes, RingingScreen.snoozeLeft(use), onSnooze)

    private fun snoozeButton(minutes: Int, left: Int, onSnooze: () -> Unit): View {
        val title = context.resources.getQuantityString(R.plurals.overlay_ringing_snooze, minutes, minutes)
        val count = context.resources.getQuantityString(R.plurals.overlay_ringing_snoozes_left, left, left)
        return LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            minimumHeight = context.dp(RingingLook.SNOOZE_MIN_DP)
            setPadding(context.dp(24), context.dp(12), context.dp(24), context.dp(12))
            background = cardFill(context, COLOR_SURFACE, COLOR_HAIRLINE, RingingLook.EDGE_DP, dashed = false).apply {
                cornerRadius = context.dpf(RingingLook.CONTROL_RADIUS_DP)
            }
            layoutParams = matchWidth().apply { topMargin = context.dp(12) }
            isClickable = true
            isFocusable = true
            contentDescription = context.getString(R.string.overlay_join, title, count)
            stateListAnimator = pressScale(this)
            speaksAsButton()
            setOnClickListener { onSnooze() }
            addView(overlayText(context, 20f, COLOR_TEXT).apply {
                text = title
                setTypeface(typeface, Typeface.BOLD)
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            })
            addView(overlayText(context, 16f, COLOR_TEXT_MUTED).apply {
                text = count
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            })
        }
    }
}

// A check in a ring, hidden from the reader, as the JS solved mark.
private class SolvedMark(context: Context) : View(context) {

    private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = context.dpf(RingingLook.MARK_EDGE_DP)
        strokeCap = Paint.Cap.ROUND
        strokeJoin = Paint.Join.ROUND
        color = Color.parseColor(COLOR_PRIMARY)
    }

    private val check = Path()

    init {
        importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
    }

    override fun onDraw(canvas: Canvas) {
        val size = minOf(width, height).toFloat()
        val edge = paint.strokeWidth
        canvas.drawCircle(width / 2f, height / 2f, (size - edge) / 2f, paint)
        check.reset()
        check.moveTo(size * 0.3f, size * 0.52f)
        check.lineTo(size * 0.44f, size * 0.66f)
        check.lineTo(size * 0.7f, size * 0.38f)
        canvas.drawPath(check, paint)
    }
}

// After the last task: the alarm has stopped, the greeting JS AfterAlarm gives, and one large way out.
internal class SolvedPageView(private val context: Context, type: RingingScreen.Type, onClose: () -> Unit) {

    private val greeting = RingingStrings.greetingOf(type)

    // The page's title, or a line over the greeting where there is one.
    private val stopped = overlayText(
        context,
        if (greeting == null) RingingLook.GREETING_SP else RingingLook.LINE_SP,
        if (greeting == null) COLOR_TEXT else COLOR_TEXT_MUTED,
    ).apply {
        text = context.getString(R.string.overlay_solved_title)
        setTypeface(typeface, Typeface.BOLD)
        isFocusable = true
        accessibilityHeading(this)
    }

    private val message = LinearLayout(context).apply {
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER
        setPadding(0, context.dp(24), 0, context.dp(24))
        val mark = context.dp(RingingLook.MARK_DP)
        addView(SolvedMark(context), LinearLayout.LayoutParams(mark, mark).apply { bottomMargin = context.dp(12) })
        addView(stopped)
        greeting?.let {
            addView(below(28, RingingLook.GREETING_SP, COLOR_TEXT, it.title).apply {
                setTypeface(typeface, Typeface.BOLD)
                accessibilityHeading(this)
            })
            addView(below(4, 20f, COLOR_TEXT_MUTED, it.line))
            it.dhikr?.let { dhikr -> addView(dhikrCard(dhikr)) }
        }
    }

    val view: View = RingingColumn(context).apply {
        layoutParams = FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.MATCH_PARENT,
            Gravity.CENTER_HORIZONTAL,
        )
        setPadding(context.dp(24), context.dp(8), context.dp(24), context.dp(32))
        // Only the message scrolls, so the way out stays in sight.
        addView(ScrollView(context).apply {
            isFillViewport = true
            addView(message)
        }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f))
        addView(overlayButton(
            context,
            context.getString(R.string.overlay_done),
            COLOR_PRIMARY,
            COLOR_TEXT_ON_ACCENT,
        ).apply {
            textSize = 24f
            setTypeface(typeface, Typeface.BOLD)
            minHeight = context.dp(RingingLook.DONE_MIN_DP)
            stateListAnimator = pressScale(this)
            setOnClickListener { onClose() }
        })
    }

    private fun below(gapDp: Int, sizeSp: Float, color: String, line: Int): TextView =
        overlayText(context, sizeSp, color).apply {
            text = context.getString(line)
            layoutParams = matchWidth().apply { topMargin = context.dp(gapDp) }
        }

    private fun dhikrCard(dhikr: RingingStrings.Saying): View = LinearLayout(context).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(context.dp(20), context.dp(20), context.dp(20), context.dp(20))
        background = cardFill(context, COLOR_SURFACE, COLOR_HAIRLINE, RingingLook.EDGE_DP, dashed = false)
        layoutParams = matchWidth().apply { topMargin = context.dp(32) }
        addView(overlayText(context, 24f, COLOR_TEXT).apply {
            text = arabicWords(dhikr.words)
            setLineSpacing(0f, 1.2f)
        })
        addView(below(12, 15f, COLOR_TEXT_MUTED, dhikr.meaning))
    }

    // The solved board held the reader's focus, so focus moves to the title.
    fun shown() {
        fadeIn(view, RingingLook.ENTER_MS)
        focusForReader(stopped)
    }
}
