param(
    [int]$X = 120,
    [int]$Y = 100,
    [int]$Width = 720,
    [int]$Height = 480
)

Add-Type -AssemblyName System.Windows.Forms
$form = New-Object System.Windows.Forms.Form
$form.Text = 'DSH window-memory native fixture'
$form.StartPosition = [System.Windows.Forms.FormStartPosition]::Manual
$form.Location = New-Object System.Drawing.Point($X, $Y)
$form.Size = New-Object System.Drawing.Size($Width, $Height)
$form.MinimumSize = New-Object System.Drawing.Size(200, 150)
$form.ShowInTaskbar = $false
$form.Add_Shown({
    [Console]::Out.WriteLine("READY $($form.Handle.ToInt64())")
    [Console]::Out.Flush()
})
[System.Windows.Forms.Application]::Run($form)
